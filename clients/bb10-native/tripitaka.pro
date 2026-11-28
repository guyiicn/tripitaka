APP_NAME = tripitaka
TARGET = tripitaka
CONFIG += qt warn_on cascades10
CONFIG -= no_qt_gui
QT += core gui sql
QMAKE_LFLAGS += -Wl,--no-undefined
INCLUDEPATH += $$PWD/build/zstd/lib $$PWD/build/zstd/build/single_file_libs
SOURCES += $$PWD/src/main.cpp $$PWD/src/productvolume.cpp $$PWD/src/qnx_zstd.c
HEADERS += $$PWD/src/productvolume.hpp
LIBS += -lbbdata -lbbmultimedia
# QNX ARM traps on the unaligned doubleword stores used by the fast decoder.
DEFINES += MEM_FORCE_MEMORY_ACCESS=0 XXH_FORCE_MEMORY_ACCESS=0
QMAKE_CFLAGS += -std=gnu99 -fno-builtin-memcpy -fno-builtin-memmove -fno-builtin-memset
