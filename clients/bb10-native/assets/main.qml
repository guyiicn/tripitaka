import bb.cascades 1.2
Page {
    id: root
    // 0 home, 1 catalogue, 2 search, 3 reader, 4 contents, 5 settings.
    property int viewMode: 0
    property variant installedActions: []
    property bool fullscreen: false
    property bool controlsVisible: false
    property bool immersive: viewMode == 3 && fullscreen && !controlsVisible
    property bool paging: viewMode == 3 && sutras.reading && actionMenuVisualState == ActionMenuVisualState.Hidden
    onPagingChanged: mediaKeys.readerActive = paging
    onImmersiveChanged: sutras.fullscreen(immersive)
    onViewModeChanged: updateActions()
    titleBar: TitleBar {
        title: root.viewMode == 1 ? "总目录" : root.viewMode == 2 ? "搜索" : root.viewMode == 3 ? sutras.title : root.viewMode == 4 ? "目录" : root.viewMode == 5 ? "阅读设置" : "大藏經"
        dismissAction: root.viewMode > 0 && root.viewMode != 5 ? backAction : null
        acceptAction: root.viewMode == 5 ? settingsBackAction : null
        visibility: root.immersive ? ChromeVisibility.Hidden : ChromeVisibility.Default
    }
    actionBarVisibility: viewMode == 0 || (viewMode == 3 && !immersive) ? ChromeVisibility.Default : ChromeVisibility.Hidden
    attachedObjects: [
        ActionItem { id: backAction; title: "返回"; imageSource: "asset:///back.png"; onTriggered: root.back() },
        ActionItem { id: settingsBackAction; title: "返回"; onTriggered: root.back() },
        ActionItem { id: searchAction; title: "搜索"; onTriggered: root.showCatalogue(true) },
        ActionItem { id: catalogueAction; title: "总目录"; onTriggered: root.showCatalogue(false) },
        ActionItem { id: fullscreenAction; title: "全屏"; imageSource: "asset:///fullscreen.png"; onTriggered: { root.fullscreen = true; root.controlsVisible = false } },
        ActionItem { id: exitAction; title: "退出全屏"; onTriggered: root.exitFullscreen() },
        ActionItem { id: contentsAction; title: "目录"; onTriggered: root.viewMode = 4 },
        ActionItem { id: settingsAction; title: "设置"; onTriggered: root.showSettings() }
    ]
    shortcuts: [
        Shortcut { key: "q"; enabled: root.paging; onTriggered: sutras.previous() },
        Shortcut { key: "p"; enabled: root.paging; onTriggered: sutras.next() },
        Shortcut { key: "m"; enabled: root.paging || root.viewMode == 4; onTriggered: root.viewMode = root.viewMode == 4 ? 3 : 4 },
        Shortcut { key: "b"; enabled: sutras.reading; onTriggered: sutras.leave() },
        Shortcut { key: "f"; enabled: root.viewMode == 3; onTriggered: { if (root.immersive) root.controlsVisible = true; else { root.fullscreen = true; root.controlsVisible = false } } }
    ]
    function updateActions() {
        for (var i=0;i<installedActions.length;i++) removeAction(installedActions[i]);
        var primary = viewMode == 0 ? [searchAction,catalogueAction] : viewMode == 3 ? [fullscreenAction] : [];
        var overflow = viewMode == 3 ? (fullscreen ? [contentsAction,settingsAction,exitAction] : [contentsAction,settingsAction]) : [];
        for (var p=0;p<primary.length;p++) addAction(primary[p],ActionBarPlacement.OnBar);
        for (var o=0;o<overflow.length;o++) addAction(overflow[o],ActionBarPlacement.InOverflow);
        installedActions = primary.concat(overflow);
    }
    onFullscreenChanged: updateActions()
    function exitFullscreen() { fullscreen = false; controlsVisible = false }
    function showCatalogue(searching) { searchField.text = ""; sutras.search(""); viewMode = searching ? 2 : 1; if(searching) searchField.requestFocus() }
    function showSettings() {
        fontChoice.selectedIndex = sutras.fontIndex;
        cellChoice.selectedIndex = sutras.cells == 15 ? 0 : sutras.cells == 20 ? 2 : 1;
        noteChoice.checked = sutras.notes;
        viewMode = 5;
    }
    function back() {
        if (viewMode == 5) { viewMode = 3; sutras.setReaderPreferences(fontChoice.selectedIndex,[15,17,20][cellChoice.selectedIndex],noteChoice.checked); }
        else if (viewMode == 4) viewMode = 3;
        else if (viewMode == 3) sutras.leave();
        else viewMode = 0;
    }
    onCreationCompleted: {
        updateActions();
        sutras.readerControlsRequested.connect(function() { if (root.viewMode == 3 && root.fullscreen) root.controlsVisible = !root.controlsVisible; });
        sutras.changed.connect(function() {
            if (sutras.reading && root.viewMode < 3) root.viewMode = 3;
            else if (!sutras.reading && root.viewMode >= 3) { root.viewMode = 0; root.exitFullscreen(); }
        });
    }
    Container {
        layout: DockLayout {}
        Container {
            visible: root.viewMode == 0
            horizontalAlignment: HorizontalAlignment.Fill
            verticalAlignment: VerticalAlignment.Fill
            Header { title: "阅读记录" }
            Label { visible: sutras.historyCount == 0; text: "暂无阅读记录"; horizontalAlignment: HorizontalAlignment.Center; topMargin: 30 }
            Label { visible: !sutras.cardReady; text: sutras.status; multiline: true; horizontalAlignment: HorizontalAlignment.Center }
            Button { visible: !sutras.cardReady; text: "重新读取 SD 卡"; horizontalAlignment: HorizontalAlignment.Center; onClicked: sutras.reload() }
            ListView {
                visible: sutras.historyCount > 0
                layoutProperties: StackLayoutProperties { spaceQuota: 1 }
                dataModel: sutras.history
                listItemComponents: [ ListItemComponent { type: ""; StandardListItem { title: ListItemData.title; description: ListItemData.description } } ]
                onTriggered: sutras.openRecent(indexPath[0])
            }
        }
        Container {
            visible: root.viewMode == 1 || root.viewMode == 2
            horizontalAlignment: HorizontalAlignment.Fill
            verticalAlignment: VerticalAlignment.Fill
            TextField { id: searchField; visible: root.viewMode == 2; hintText: "搜经名或经号"; onTextChanging: if(root.viewMode == 2) sutras.search(text) }
            Label { visible: !sutras.cardReady; text: sutras.status; multiline: true }
            Button { visible: !sutras.cardReady; text: "重新读取 SD 卡"; onClicked: sutras.reload() }
            ListView {
                layoutProperties: StackLayoutProperties { spaceQuota: 1 }
                dataModel: sutras.model
                listItemComponents: [ ListItemComponent { type: ""; StandardListItem { title: ListItemData.title; description: ListItemData.description } } ]
                onTriggered: sutras.open(indexPath[0])
            }
        }
        ListView {
            visible: root.viewMode == 4
            horizontalAlignment: HorizontalAlignment.Fill
            verticalAlignment: VerticalAlignment.Fill
            dataModel: sutras.toc
            listItemComponents: [ ListItemComponent { type: ""; StandardListItem { title: ListItemData.title; description: ListItemData.description } } ]
            onTriggered: { root.viewMode = 3; sutras.chooseToc(indexPath[0]); }
        }
        Container {
            visible: root.viewMode == 5
            horizontalAlignment: HorizontalAlignment.Fill
            verticalAlignment: VerticalAlignment.Fill
            leftPadding: 24; rightPadding: 24; topPadding: 20
            DropDown {
                id: fontChoice; title: "字体"
                Option { text: "京華老宋体" }
                Option { text: "汇文明朝体" }
                Option { text: "令东齐伋体·明刻本" }
                Option { text: "思源宋体" }
                Option { text: "霞鹜文楷" }
            }
            DropDown {
                id: cellChoice; title: "每列字数"
                Option { text: "15 字" }
                Option { text: "17 字" }
                Option { text: "20 字" }
            }
            Container {
                layout: StackLayout { orientation: LayoutOrientation.LeftToRight }
                Label { text: "显示双行夹注"; verticalAlignment: VerticalAlignment.Center; layoutProperties: StackLayoutProperties { spaceQuota: 1 } }
                ToggleButton { id: noteChoice; verticalAlignment: VerticalAlignment.Center }
            }
        }
        Container {
            visible: root.viewMode == 3
            horizontalAlignment: HorizontalAlignment.Fill
            verticalAlignment: VerticalAlignment.Fill
            layout: DockLayout {}
            attachedObjects: [ LayoutUpdateHandler { id: readerPaneLayout } ]
            WebView {
                objectName: "sutraWeb"
                horizontalAlignment: HorizontalAlignment.Fill
                verticalAlignment: VerticalAlignment.Fill
                preferredHeight: readerPaneLayout.layoutFrame.height
                minHeight: readerPaneLayout.layoutFrame.height
                maxHeight: readerPaneLayout.layoutFrame.height
                focusPolicy: FocusPolicy.None
                settings.javaScriptEnabled: true
                settings.defaultTextCodecName: "UTF-8"
                settings.zoomToFitEnabled: false
                settings.textAutosizingEnabled: false
                settings.viewport: { "width": "device-width", "initial-scale": 1.0 }
                attachedObjects: [ LayoutUpdateHandler { id: readerWebLayout; onLayoutFrameChanged: sutras.readerGeometry(readerWebLayout.layoutFrame.width,readerWebLayout.layoutFrame.height) } ]
            }
        }
    }
}
