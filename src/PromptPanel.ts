import * as vscode from 'vscode';
import * as fs from 'fs';
import { PromptStore } from './promptStore';

export class PromptPanelProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'claudePromptHub.panel';
  private _view?: vscode.WebviewView;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly store: PromptStore
  ) {}

  resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ): void {
    this._view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri],
    };

    webviewView.webview.html = this.buildHtml();

    webviewView.webview.onDidReceiveMessage(message => {
      switch (message.command) {
        case 'insertPrompt':
          this.insertIntoTerminal(message.text as string);
          break;
        case 'copyPrompt':
          vscode.env.clipboard.writeText(message.text as string);
          vscode.window.showInformationMessage('Prompt copied to clipboard.');
          break;
        case 'openGlobalPrompts':
          this.store.openGlobalPromptsFile();
          break;
        case 'openProjectPrompts':
          this.store.openProjectPromptsFile();
          break;
        case 'sendToChat':
          this.sendToChat(message.text as string);
          break;
        case 'reload':
          this.reload();
          break;
      }
    });
  }

  reload(): void {
    if (!this._view) { return; }
    const library = this.store.load();
    this._view.webview.postMessage({ command: 'updateLibrary', library });
    vscode.window.setStatusBarMessage('$(sync) Prompts reloaded', 2000);
  }

  private buildHtml(): string {
    const library = this.store.load();
    const libraryJson = JSON.stringify(library);

    // Load the HTML template from media/webview.html
    const htmlPath = vscode.Uri.joinPath(this.extensionUri, 'media', 'webview.html').fsPath;
    let html = fs.readFileSync(htmlPath, 'utf8');

    // Inject the initial library data into the webview script
    html = html.replace(
      "let library = { categories: [] };",
      `let library = ${libraryJson};`
    );

    return html;
  }

  private async sendToChat(text: string): Promise<void> {
    try {
      await vscode.commands.executeCommand('workbench.action.chat.open', {
        query: text,
        isPartialQuery: true,
      });
      vscode.window.setStatusBarMessage('$(comment) Prompt staged in Chat — press Enter to send', 3000);
    } catch {
      // Chat panel not available (no Copilot/Cline) — fall back to clipboard
      await vscode.env.clipboard.writeText(text);
      vscode.window.showInformationMessage('Chat panel unavailable — prompt copied to clipboard instead.');
    }
  }

  private insertIntoTerminal(text: string): void {
    const config = vscode.workspace.getConfiguration('claudePromptHub');
    const withEnter = config.get<boolean>('sendWithEnter', false);

    let terminal = vscode.window.activeTerminal;
    if (!terminal) {
      terminal = vscode.window.createTerminal('Claude');
    }
    terminal.show(true);
    terminal.sendText(text, withEnter);

    if (!withEnter) {
      vscode.window.setStatusBarMessage('$(terminal) Prompt staged — press Enter to send', 3000);
    }
  }
}
