#include "productvolume.hpp"
#include <QSettings>
#include <bb/multimedia/MediaKey>
#include <bb/multimedia/MediaKeyNotification>
using namespace bb::multimedia;
ProductVolume::ProductVolume(QObject *parent) : QObject(parent), m_enabled(QSettings("data/product/shortcuts.ini",QSettings::IniFormat).value("volumePaging",true).toBool()), m_reading(false), m_foreground(false), m_up(0), m_down(0) {}
void ProductVolume::setEnabled(bool enabled) {
 if (enabled == m_enabled) return;
 QSettings settings("data/product/shortcuts.ini",QSettings::IniFormat);
 settings.setValue("volumePaging",enabled);
 m_enabled=enabled; update(); emit enabledChanged();
}
void ProductVolume::setReaderActive(bool active) { m_reading=active; update(); }
void ProductVolume::suspend(){ m_foreground=false; update(); }
void ProductVolume::resume(){ m_foreground=true; update(); }
void ProductVolume::up(){ if(m_enabled&&m_reading&&m_foreground){qDebug("reader-volume press=up");emit previous();} }
void ProductVolume::down(){ if(m_enabled&&m_reading&&m_foreground){qDebug("reader-volume press=down");emit next();} }
void ProductVolume::update(){
 const bool want=m_enabled&&m_reading&&m_foreground;
 if(want&&!m_up){
  m_up=new MediaKeyWatcher(MediaKey::VolumeUp,this); m_down=new MediaKeyWatcher(MediaKey::VolumeDown,this);
  m_up->setNotification(MediaKeyNotification::Threshold);
  m_down->setNotification(MediaKeyNotification::Threshold);
  const bool upConnected=connect(m_up,SIGNAL(shortPress(bb::multimedia::MediaKey::Type)),this,SLOT(up()));
  const bool downConnected=connect(m_down,SIGNAL(shortPress(bb::multimedia::MediaKey::Type)),this,SLOT(down()));
  qDebug("reader-volume watchers up=%d down=%d",int(upConnected),int(downConnected));
 }else if(!want&&m_up){delete m_up;m_up=0;delete m_down;m_down=0;}
}
