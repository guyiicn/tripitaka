#!/usr/bin/env bash
set -eo pipefail
source /root/bbndk/bbndk-env_10_3_1_995.sh
cd /src
mkdir -p build/arm
cd build/arm
qmake -spec blackberry-armv7le-qcc ../../tripitaka.pro CONFIG+=device CONFIG+=release
make -j4
cd /src
if [[ ${1:-} == compile ]]; then exit; fi
for file in reader.html bridge.js; do test -s "build/web/$file"; done
readelf --dyn-syms --wide build/arm/o.le-v7/tripitaka.so | grep -E 'GLOBAL +DEFAULT +[0-9]+ +main$'
test "$(find build/web/font -type f -name '*.woff' |wc -l)" -eq 7
{
cat <<'XML'
<?xml version="1.0" encoding="utf-8"?>
<qnx xmlns="http://www.qnx.com/schemas/application/1.0">
<id>com.guyii.tripitaka.bb10</id><name>大藏經</name><versionNumber>0.1.0</versionNumber><buildId>7</buildId><author>guyiicn</author>
<description>CBETA offline vertical reader, with an external memory card required.</description>
<initialWindow><aspectRatio>portrait</aspectRatio><autoOrients>false</autoOrients><systemChrome>none</systemChrome></initialWindow>
<configuration name="Device-Release"><entryPointType>Qnx/Cascades</entryPointType><platformArchitecture>armle-v7</platformArchitecture><asset path="build/arm/o.le-v7/tripitaka.so" entry="true" type="Qnx/Elf">tripitaka.so</asset></configuration>
<icon><image>icon.png</image><image>icon94.png</image></icon>
<asset path="assets/icon.png">icon.png</asset><asset path="assets/icon94.png">icon94.png</asset>
<asset path="assets/main.qml">assets/main.qml</asset><asset path="assets/back.png">assets/back.png</asset><asset path="assets/fullscreen.png">assets/fullscreen.png</asset>
<asset path="build/licenses/NOTICE.md">assets/NOTICE.md</asset><asset path="build/licenses/LICENSE">assets/LICENSE</asset><asset path="build/licenses/zstd-LICENSE">assets/zstd-LICENSE</asset>
<permission system="true">run_native</permission><permission>access_shared</permission>
XML
find build/web -type f -print | LC_ALL=C sort | while IFS= read -r file; do printf '<asset path="%s">assets/%s</asset>\n' "$file" "${file#build/}"; done
printf '</qnx>\n'
} > bar-descriptor.generated.xml
blackberry-nativepackager -package build/tripitaka-bb10-0.1.0.7.bar -configuration Device-Release bar-descriptor.generated.xml
unzip -tq build/tripitaka-bb10-0.1.0.7.bar
