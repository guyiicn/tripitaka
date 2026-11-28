#ifndef PRODUCTVOLUME_HPP
#define PRODUCTVOLUME_HPP
#include <QObject>
#include <bb/multimedia/MediaKeyWatcher>

class ProductVolume : public QObject {
 Q_OBJECT
 Q_PROPERTY(bool enabled READ enabled WRITE setEnabled NOTIFY enabledChanged)
 Q_PROPERTY(bool readerActive READ readerActive WRITE setReaderActive)
public:
 explicit ProductVolume(QObject *parent = 0);
 bool enabled() const { return m_enabled; }
 bool readerActive() const { return m_reading; }
 void setEnabled(bool enabled);
 void setReaderActive(bool active);
public slots:
 void suspend();
 void resume();
signals:
 void enabledChanged();
 void previous();
 void next();
private slots:
 void up();
 void down();
private:
 void update();
 bool m_enabled, m_reading, m_foreground;
 bb::multimedia::MediaKeyWatcher *m_up, *m_down;
};
#endif
