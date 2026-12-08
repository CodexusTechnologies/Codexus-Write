import { webview } from '@kit.ArkWeb';
import { picker, fileIo } from '@kit.CoreFileKit';
import { common } from '@kit.AbilityKit';
import { util } from '@kit.ArkTS';
import { promptAction } from '@kit.ArkUI';
import { BusinessError } from '@kit.BasicServicesKit';

/**
 * Native bridge exposed to the Codexus Write interface as window.codexusHarmony.
 * The web layer calls saveFile(name, base64) for every export.
 */
class CodexusBridge {
  private context: common.UIAbilityContext;

  constructor(context: common.UIAbilityContext) {
    this.context = context;
  }

  saveFile(name: string, base64: string): string {
    const helper: util.Base64Helper = new util.Base64Helper();
    const bytes: Uint8Array = helper.decodeSync(base64);
    const options: picker.DocumentSaveOptions = new picker.DocumentSaveOptions();
    options.newFileNames = [name];
    const documentPicker: picker.DocumentViewPicker = new picker.DocumentViewPicker(this.context);
    documentPicker.save(options).then((uris: Array<string>) => {
      if (uris.length === 0) {
        return;
      }
      const file: fileIo.File = fileIo.openSync(uris[0], fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.CREATE | fileIo.OpenMode.TRUNC);
      fileIo.writeSync(file.fd, bytes.buffer);
      fileIo.closeSync(file);
      promptAction.showToast({ message: 'Saved ' + name });
    }).catch((err: BusinessError) => {
      promptAction.showToast({ message: 'Could not save: ' + err.message });
    });
    return name;
  }

  print(): void {
    promptAction.showToast({ message: 'Tip: export as Word and share it to print from any device' });
  }
}

@Entry
@Component
struct Index {
  private controller: webview.WebviewController = new webview.WebviewController();
  private bridge: CodexusBridge = new CodexusBridge(getContext(this) as common.UIAbilityContext);

  aboutToAppear(): void {
    webview.WebviewController.setWebDebuggingAccess(false);
  }

  build() {
    Column() {
      Web({ src: $rawfile('app/index.html'), controller: this.controller })
        .width('100%')
        .height('100%')
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .databaseAccess(true)
        .fileAccess(true)
        .zoomAccess(false)
        .javaScriptProxy({
          object: this.bridge,
          name: 'codexusHarmony',
          methodList: ['saveFile', 'print'],
          controller: this.controller
        })
        .onShowFileSelector((event) => {
          const documentPicker: picker.DocumentViewPicker = new picker.DocumentViewPicker(getContext(this) as common.UIAbilityContext);
          documentPicker.select().then((uris: Array<string>) => {
            event?.result.handleFileList(uris);
          }).catch(() => {
            event?.result.handleFileList([]);
          });
          return true;
        })
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#EEF1F8')
    .expandSafeArea()
  }
}
