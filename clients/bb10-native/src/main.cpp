#include <bb/cascades/Application>
#include <bb/cascades/AbstractPane>
#include <bb/cascades/ArrayDataModel>
#include <bb/cascades/QmlDocument>
#include <bb/cascades/WebView>
#include <bb/cascades/WebNavigationRequest>
#include <bb/data/JsonDataAccess>
#include <QDir>
#include <QElapsedTimer>
#include <QFile>
#include <QFileInfo>
#include <QRegExp>
#include <QSettings>
#include <QSqlDatabase>
#include <QSqlQuery>
#include <QTextCodec>
#include <QTextStream>
#include <QTimer>
#include <sys/stat.h>
#include <zstd.h>
#include "productvolume.hpp"

using namespace bb::cascades;
namespace {
const char *Card="/accounts/1000/removable/sdcard";
const char *Path="/accounts/1000/removable/sdcard/tripitaka-bb10/tripitaka.db";
const char *Reader="local:///assets/web/reader.html";
const unsigned MaxPayload=12U*1024*1024;
bool cardMounted(){struct stat card,parent;return stat(Card,&card)==0&&stat("/accounts/1000/removable",&parent)==0&&card.st_dev!=parent.st_dev;}
}
class Sutras : public QObject {
    Q_OBJECT
    Q_PROPERTY(bb::cascades::ArrayDataModel* model READ model CONSTANT)
    Q_PROPERTY(bb::cascades::ArrayDataModel* history READ history CONSTANT)
    Q_PROPERTY(bb::cascades::ArrayDataModel* toc READ toc CONSTANT)
    Q_PROPERTY(bool cardReady READ cardReady NOTIFY changed)
    Q_PROPERTY(int historyCount READ historyCount NOTIFY historyChanged)
    Q_PROPERTY(int fontIndex READ fontIndex NOTIFY preferencesChanged)
    Q_PROPERTY(int cells READ cells NOTIFY preferencesChanged)
    Q_PROPERTY(bool notes READ notes NOTIFY preferencesChanged)
    Q_PROPERTY(QString status READ status NOTIFY changed)
    Q_PROPERTY(QString title READ title NOTIFY changed)
    Q_PROPERTY(bool reading READ reading NOTIFY changed)
public:
    Sutras():m_web(0),m_model(new ArrayDataModel(this)),m_history(new ArrayDataModel(this)),m_toc(new ArrayDataModel(this)),m_progress(QString::fromLatin1("data/tripitaka-progress.ini"),QSettings::IniFormat),m_db(QSqlDatabase::addDatabase("QSQLITE")),m_zstd(ZSTD_createDCtx()),m_chapterChars(0),m_generation(0),m_leaving(0) {
        refreshHistory();
        m_poll.setInterval(1500);connect(&m_poll,SIGNAL(timeout()),this,SLOT(poll()));m_poll.start();
    }
    ~Sutras(){ZSTD_freeDCtx(m_zstd);m_db.close();}
    ArrayDataModel *model() const{return m_model;}
    ArrayDataModel *history() const{return m_history;}
    ArrayDataModel *toc() const{return m_toc;}
    bool cardReady() const{return m_db.isOpen()&&!m_rows.isEmpty();}
    int historyCount() const{return m_history->size();}
    int fontIndex() const{return qBound(0,m_progress.value("reader/font",0).toInt(),4);}
    int cells() const{const int n=m_progress.value("reader/cells",17).toInt();return n==15||n==20?n:17;}
    bool notes() const{return m_progress.value("reader/notes",true).toBool();}
    QString status()const{return m_status;}
    QString title()const{return m_title;}
    bool reading()const{return !m_id.isEmpty();}
    void attach(WebView *web){m_web=web;connect(web,SIGNAL(messageReceived(QVariantMap)),this,SLOT(message(QVariantMap)));connect(web,SIGNAL(navigationRequested(bb::cascades::WebNavigationRequest*)),this,SLOT(navigate(bb::cascades::WebNavigationRequest*)));}
    Q_INVOKABLE void reload(){
        m_model->clear();m_rows.clear();m_db.close();m_dict.clear();
        QFileInfo f(QString::fromLatin1(Path));
        if(!cardMounted()||!f.isFile()||f.isSymLink()){statusText(QString::fromUtf8("请插入存有经藏库的 SD 卡"));return;}
        m_db.setDatabaseName(QString::fromLatin1(Path));m_db.setConnectOptions("QSQLITE_OPEN_READONLY");
        if(!m_db.open()){statusText(QString::fromUtf8("无法打开 SD 卡经藏库"));return;}
        QSqlQuery q(m_db);
        if(!q.exec("SELECT v FROM kv WHERE k='dict'")||!q.next()||(m_dict=q.value(0).toByteArray()).size()!=131072){m_db.close();statusText(QString::fromUtf8("经藏库词典不完整"));return;}
        const QByteArray rows=lookup("SELECT v FROM kv WHERE k='catalog'",QString(),QString());
        bb::data::JsonDataAccess json;m_rows=json.loadFromBuffer(rows).toList();
        if(m_rows.isEmpty()||m_rows.size()>12000){m_db.close();m_rows.clear();statusText(QString::fromUtf8("经藏目录无法读取"));return;}
        search(QString());qWarning("tripitaka sd-catalog rows=%d",int(m_rows.size()));
    }
    Q_INVOKABLE void search(const QString &term){
        if(!m_db.isOpen())return;
        const QString t=term.trimmed();m_model->clear();
        foreach(const QVariant &entry,m_rows){QVariantMap row=entry.toMap();
            if(t.isEmpty()||row.value("title").toString().contains(t,Qt::CaseInsensitive)||row.value("s").toString().contains(t,Qt::CaseInsensitive)||row.value("id").toString().contains(t,Qt::CaseInsensitive)){
                row["description"]=row.value("id").toString()+QString::fromUtf8(" · %1 卷").arg(row.value("juans").toInt());m_model->append(row);
            }
        }
        statusText(QString::fromUtf8("SD 卡 · %1 部").arg(m_model->size()));
    }
    Q_INVOKABLE void open(int index){if(index>=0&&index<m_model->size())openRow(m_model->value(index).toMap());}
    Q_INVOKABLE void openRecent(int index){if(index>=0&&index<m_history->size())openRow(m_history->value(index).toMap());}
    void openRow(const QVariantMap &pick){
        if(!m_web||!m_db.isOpen()||!cardMounted()){statusText(QString::fromUtf8("请插入存有经藏库的 SD 卡"));return;}
        const QString id=pick.value("id").toString();
        if(!QRegExp("[A-Za-z0-9]{1,24}").exactMatch(id))return;
        ++m_generation;m_id=id;m_title=pick.value("title").toString();
        qWarning("tripitaka reader stage=open id=%s",qPrintable(id));
        m_openTimer.restart();m_toc->clear();m_currentPart.clear();m_chapterChars=0;
        const QString part=m_progress.value("positions/"+id+"/part").toString();
        const int ci=m_progress.value("positions/"+id+"/ci").toInt();
        QString query="?t="+id+"&g="+QString::number(m_generation)+"&font="+QString::number(fontIndex())+"&n="+QString::number(cells())+"&note="+QString::number(notes()?1:0);
        if(QRegExp("[A-Za-z0-9_]{1,24}").exactMatch(part)&&ci>=0)query+="&j="+part+"&ci="+QString::number(ci);
        emit changed();m_web->setUrl(QUrl(QString::fromLatin1(Reader)+query));
    }
    Q_INVOKABLE void leave(){if(reading()){m_leaving=m_generation;run("if(window.savePos)savePos(); if(window.bbSend)bbSend('library');");QTimer::singleShot(350,this,SLOT(finishLeave()));}}
    Q_INVOKABLE void library(){if(reading()){m_id.clear();m_title.clear();emit changed();}}
    Q_INVOKABLE void fullscreen(bool enabled){run(enabled?"bbFullscreen(true);":"bbFullscreen(false);");}
    Q_INVOKABLE void readerGeometry(float width,float height){
        if(reading())qWarning("tripitaka reader native_viewport=%.0fx%.0f",double(width),double(height));
    }
    Q_INVOKABLE void chooseToc(int index){
        if(index<0||index>=m_toc->size())return;
        const QVariantMap row=m_toc->value(index).toMap();
        const QString part=row.value("part").toString();
        if(QRegExp("[A-Za-z0-9_]{1,24}").exactMatch(part))run("window.go('"+part+"');");
        else run("window.jumpFen("+QString::number(row.value("section").toInt())+");");
    }
    Q_INVOKABLE void setReaderPreferences(int font,int n,bool showNotes){
        if(font<0||font>4||(n!=15&&n!=17&&n!=20))return;
        if(font==fontIndex()&&n==cells()&&showNotes==notes())return;
        m_progress.setValue("reader/font",font);m_progress.setValue("reader/cells",n);m_progress.setValue("reader/notes",showNotes);m_progress.sync();emit preferencesChanged();
        run(QString::fromLatin1("bbApplyPreferences(%1,%2,%3);").arg(font).arg(n).arg(showNotes?"true":"false"));
    }
public slots:
    void previous(){run("if(window.pageMove&&window.DATA)pageMove(1);");}
    void next(){run("if(window.pageMove&&window.DATA)pageMove(-1);");}
private slots:
    void finishLeave(){if(reading()&&m_leaving==m_generation)library();}
    void poll(){if(m_db.isOpen()&&(!cardMounted()||!QFileInfo(QString::fromLatin1(Path)).isFile())){library();reload();}}
    void navigate(bb::cascades::WebNavigationRequest *r){if(r->url().scheme()!=QLatin1String("local")||r->url().path()!=QLatin1String("/assets/web/reader.html"))r->ignore();}
    void message(const QVariantMap &message){
        const QUrl u=message.value("origin").toUrl();
        if(!reading()||u.scheme()!=QLatin1String("local")||u.path()!=QLatin1String("/assets/web/reader.html"))return;
        bb::data::JsonDataAccess json;
        const QVariantMap m=json.loadFromBuffer(message.value("data").toString().toUtf8()).toMap();
        if(m.value("generation").toInt()!=m_generation)return;
        if(m.value("action")==QLatin1String("stage")){qWarning("tripitaka reader stage=%s elapsed_ms=%lld js_ms=%d",qPrintable(m.value("stage").toString().left(32)),static_cast<long long>(m_openTimer.elapsed()),m.value("ms").toInt());return;}
        if(m.value("action")==QLatin1String("geometry")){qWarning("tripitaka reader web_viewport=%dx%d scroll=%dx%d visible_columns_or_plates=%d",m.value("vw").toInt(),m.value("vh").toInt(),m.value("w").toInt(),m.value("h").toInt(),m.value("visible").toInt());return;}
        if(m.value("action")==QLatin1String("toc")){updateToc(m);return;}
        if(m.value("action")==QLatin1String("script-error")){qWarning("tripitaka reader JS line=%d detail=%s",m.value("line").toInt(),qPrintable(m.value("detail").toString().left(160)));return;}
        if(m.value("action")==QLatin1String("position")){savePosition(m);return;}
        if(m.value("action")==QLatin1String("library")){library();return;}
        if(m.value("action")==QLatin1String("reader-controls")){emit readerControlsRequested();return;}
        if(m.value("action")!=QLatin1String("read"))return;
        QRegExp pattern("data/([A-Za-z0-9]{1,24})/([A-Za-z0-9_]{1,24})\\.json");
        const int n=m.value("token").toInt();if(n<=0||!pattern.exactMatch(m.value("path").toString())||pattern.cap(1)!=m_id)return;
        const QString part=pattern.cap(2);
        QElapsedTimer readTimer;readTimer.start();
        const QByteArray raw=part==QLatin1String("_meta")?lookup("SELECT zb FROM meta WHERE id=?",m_id,QString()):lookup("SELECT zb FROM juan WHERE id=? AND jn=?",m_id,part);
        if(part!=QLatin1String("_meta")&&!raw.isEmpty()){
            const QString text=json.loadFromBuffer(raw).toMap().value("text").toString();
            m_currentPart=part;m_chapterChars=text.size();
        }
        qWarning("tripitaka reader id=%s part=%s bytes=%d native_ms=%lld",qPrintable(m_id),qPrintable(part),int(raw.size()),static_cast<long long>(readTimer.elapsed()));
        run(QString::fromLatin1("bbReply(%1,'%2');").arg(n).arg(QString::fromLatin1(raw.toBase64())));
    }
signals:
    void changed();
    void readerControlsRequested();
    void historyChanged();
    void preferencesChanged();
private:
    void run(const QString &js){if(m_web&&reading())m_web->evaluateJavaScript(js,JavaScriptWorld::Normal);}
    void statusText(const QString &text){m_status=text;emit changed();}
    QByteArray lookup(const QString &sql,const QString &id,const QString &part){
        if(!m_db.isOpen()||!cardMounted()||!m_zstd)return QByteArray();
        QSqlQuery q(m_db);if(!q.prepare(sql))return QByteArray();
        if(!id.isEmpty())q.addBindValue(id);
        if(!part.isEmpty())q.addBindValue(part);
        if(!q.exec()||!q.next())return QByteArray();
        const QByteArray packed=q.value(0).toByteArray();
        const unsigned long long size=ZSTD_getFrameContentSize(packed.constData(),packed.size());
        if(!size||size>MaxPayload)return QByteArray();
        QByteArray raw(int(size),'\0');
        const size_t got=ZSTD_decompress_usingDict(m_zstd,raw.data(),raw.size(),packed.constData(),packed.size(),m_dict.constData(),m_dict.size());
        return got==size?raw:QByteArray();
    }
    void updateToc(const QVariantMap &packet){
        if(packet.value("part").toString()!=m_currentPart)return;
        const QVariantList volumes=packet.value("volumes").toList(), sections=packet.value("sections").toList();
        if(volumes.size()>2048||sections.size()>4096)return;
        m_toc->clear();
        foreach(const QVariant &v,volumes){const QString part=v.toString();if(!QRegExp("[A-Za-z0-9_]{1,24}").exactMatch(part))continue;QVariantMap row;row["title"]=QString::fromUtf8("卷 ")+part;row["part"]=part;if(part==m_currentPart)row["description"]=QString::fromUtf8("当前卷");m_toc->append(row);}
        for(int i=0;i<sections.size();++i){const QString title=sections.at(i).toString().trimmed().left(180);if(title.isEmpty())continue;QVariantMap row;row["title"]=title;row["description"]=QString::fromUtf8("卷内品目");row["section"]=i;m_toc->append(row);}
    }
    void refreshHistory(){
        m_history->clear();
        const QStringList ids=m_progress.value("recent").toStringList();
        foreach(const QString &id,ids){
            if(m_history->size()>=10)break;
            if(!QRegExp("[A-Za-z0-9]{1,24}").exactMatch(id))continue;
            const QString base="positions/"+id+"/";
            QVariantMap row;row["id"]=id;row["title"]=m_progress.value(base+"title",id);
            row["description"]=id+QString::fromUtf8(" · 卷 ")+m_progress.value(base+"part").toString();m_history->append(row);
        }
        emit historyChanged();
    }
    void savePosition(const QVariantMap &m){
        const QString part=m.value("part").toString();bool ok=false;
        const double number=m.value("ci").toDouble(&ok);
        if(!ok||!(number>=0&&number<m_chapterChars)||number!=int(number)||part!=m_currentPart)return;
        const int ci=int(number);const QString base="positions/"+m_id+"/";
        QStringList ids=m_progress.value("recent").toStringList();
        if(!ids.isEmpty()&&ids.first()==m_id&&m_progress.value(base+"part").toString()==part&&m_progress.value(base+"ci").toInt()==ci)return;
        ids.removeAll(m_id);ids.prepend(m_id);while(ids.size()>10)ids.removeLast();
        m_progress.setValue("recent",ids);m_progress.setValue(base+"title",m_title);
        m_progress.setValue(base+"part",part);m_progress.setValue(base+"ci",ci);m_progress.sync();refreshHistory();
    }
    WebView *m_web;ArrayDataModel *m_model,*m_history,*m_toc;QElapsedTimer m_openTimer;QSettings m_progress;QSqlDatabase m_db;ZSTD_DCtx *m_zstd;QTimer m_poll;
    QString m_currentPart;int m_chapterChars;
    int m_generation,m_leaving;QString m_id,m_title,m_status;QByteArray m_dict;QVariantList m_rows;
};
Q_DECL_EXPORT int main(int argc,char **argv){
    QTextCodec::setCodecForCStrings(QTextCodec::codecForName("UTF-8"));
    Application app(argc,argv);QDir().mkpath("data/product");Sutras sutras;ProductVolume keys;
    qWarning("tripitaka startup=main-entered");
    QObject::connect(&app,SIGNAL(fullscreen()),&keys,SLOT(resume()));QObject::connect(&app,SIGNAL(thumbnail()),&keys,SLOT(suspend()));QObject::connect(&app,SIGNAL(invisible()),&keys,SLOT(suspend()));
    QObject::connect(&keys,SIGNAL(previous()),&sutras,SLOT(previous()));QObject::connect(&keys,SIGNAL(next()),&sutras,SLOT(next()));
    QmlDocument *doc=QmlDocument::create("asset:///main.qml");doc->setContextProperty("sutras",&sutras);doc->setContextProperty("mediaKeys",&keys);
    AbstractPane *root=doc->createRootObject<AbstractPane>();if(!root){QFile f("data/qml-error.log");if(f.open(QIODevice::WriteOnly)){QTextStream out(&f);foreach(const QDeclarativeError &e,doc->errors())out<<e.toString()<<'\n';}return 1;}
    sutras.attach(root->findChild<WebView*>("sutraWeb"));app.setScene(root);keys.resume();sutras.reload();return Application::exec();
}
#include "main.moc"
