import type { ConnectionStatus } from '../../shared/types.ts';

export interface InlineChipRenderState {
  enabled: boolean;
  anchor: Element | null;
  status: ConnectionStatus;
  enabledCount: number;
  totalCount: number;
  pendingAuthCount: number;
  theme?: 'light' | 'dark';
  onInsertTools: () => void;
  onOpenSidebar: () => void;
}

const HOST_ID = 'anima-inline-chip-host';

/**
 * Resolves the safe container for mounting the inline chip, never inside a `<button>`.
 */
export function resolveInlineMountTarget(anchor: Element | null): Element | null {
  if (!anchor) return null;
  if (anchor.tagName?.toUpperCase() === 'BUTTON') {
    return anchor.parentElement;
  }
  if (typeof anchor.closest === 'function') {
    const btn = anchor.closest('button');
    if (btn) return btn.parentElement;
  }
  return anchor;
}

/**
 * Isolated Shadow DOM chip mounted inside the web AI composer toolbar (`getInlineAnchor`).
 * Never leaks CSS into host pages and cleans up / re-mounts seamlessly across SPA rerenders.
 */
export class InlineChipController {
  private host: HTMLDivElement | null = null;
  private root: ShadowRoot | null = null;
  private insertBtn: HTMLButtonElement | null = null;
  private drawerBtn: HTMLButtonElement | null = null;
  private dotEl: HTMLSpanElement | null = null;
  private labelEl: HTMLSpanElement | null = null;
  private authBadgeEl: HTMLSpanElement | null = null;
  private countdownEl: HTMLSpanElement | null = null;
  private latestState: InlineChipRenderState | null = null;
  private countdownSeconds: number | null = null;

  private ensureDom(): void {
    if (this.host && this.root) return;
    const host = document.createElement('div');
    host.id = HOST_ID;
    host.setAttribute('data-anima-ui', 'true');
    host.style.cssText = 'display:inline-flex;align-items:center;margin:0 4px;vertical-align:middle;';

    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      :host {
        --chip-bg: rgba(255, 255, 255, 0.94);
        --chip-border: rgba(14, 165, 233, 0.32);
        --chip-shadow: 0 2px 10px rgba(15, 23, 42, 0.1);
        --chip-text: #1e293b;
        --chip-hover: rgba(14, 165, 233, 0.12);
        --chip-auth-bg: rgba(139, 92, 246, 0.12);
        --chip-auth-text: #6d28d9;
        --chip-auth-border: rgba(139, 92, 246, 0.35);
        --chip-cd-bg: rgba(245, 158, 11, 0.14);
        --chip-cd-text: #b45309;
        --chip-cd-border: rgba(245, 158, 11, 0.42);
        --chip-cd-hover: rgba(245, 158, 11, 0.24);
      }
      :host([data-theme="dark"]) {
        --chip-bg: rgba(15, 23, 42, 0.9);
        --chip-border: rgba(56, 189, 248, 0.35);
        --chip-shadow: 0 2px 8px rgba(2, 6, 23, 0.25);
        --chip-text: #e2e8f0;
        --chip-hover: rgba(56, 189, 248, 0.16);
        --chip-auth-bg: rgba(167, 139, 250, 0.25);
        --chip-auth-text: #e9d5ff;
        --chip-auth-border: rgba(167, 139, 250, 0.55);
        --chip-cd-bg: rgba(251, 191, 36, 0.22);
        --chip-cd-text: #fde68a;
        --chip-cd-border: rgba(251, 191, 36, 0.6);
        --chip-cd-hover: rgba(251, 191, 36, 0.38);
      }
      .chip-wrap {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        padding: 2px 4px;
        border-radius: 999px;
        background: var(--chip-bg);
        border: 1px solid var(--chip-border);
        box-shadow: var(--chip-shadow);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 11px;
        line-height: 1;
        color: var(--chip-text);
        user-select: none;
      }
      button {
        appearance: none;
        border: none;
        background: transparent;
        color: inherit;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 4px 6px;
        border-radius: 999px;
        font: inherit;
        font-weight: 600;
        transition: background 120ms ease;
      }
      button:hover {
        background: var(--chip-hover);
      }
      .dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #94a3b8;
        flex-shrink: 0;
      }
      .dot.connected { background: #10b981; box-shadow: 0 0 6px rgba(16, 185, 129, 0.6); }
      .dot.connecting { background: #f59e0b; }
      .dot.error { background: #ef4444; }
      .auth {
        background: var(--chip-auth-bg);
        color: var(--chip-auth-text);
        border: 1px solid var(--chip-auth-border);
        padding: 2px 6px;
        border-radius: 999px;
        font-size: 10px;
        font-weight: 700;
      }
      .countdown {
        background: var(--chip-cd-bg);
        color: var(--chip-cd-text);
        border: 1px solid var(--chip-cd-border);
        padding: 2px 6px;
        border-radius: 999px;
        font-size: 10px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        cursor: pointer;
      }
      .countdown:hover {
        background: var(--chip-cd-hover);
      }
    `;

    const wrap = document.createElement('div');
    wrap.className = 'chip-wrap';

    const insertBtn = document.createElement('button');
    insertBtn.type = 'button';
    insertBtn.className = 'insert-btn';
    insertBtn.title = 'Insert Anima MCP Tools into Composer';

    const dotEl = document.createElement('span');
    dotEl.className = 'dot';

    const labelEl = document.createElement('span');
    labelEl.className = 'label';
    labelEl.textContent = 'MCP';

    insertBtn.append(dotEl, labelEl);

    const drawerBtn = document.createElement('button');
    drawerBtn.type = 'button';
    drawerBtn.className = 'drawer-btn';
    drawerBtn.title = 'Open Anima Bridge Sidebar';

    const gearEl = document.createElement('span');
    gearEl.textContent = '⚙';

    const authBadgeEl = document.createElement('span');
    authBadgeEl.className = 'auth';
    authBadgeEl.style.display = 'none';

    const countdownEl = document.createElement('span');
    countdownEl.className = 'countdown';
    countdownEl.style.display = 'none';

    drawerBtn.append(gearEl, authBadgeEl, countdownEl);
    wrap.append(insertBtn, drawerBtn);
    shadow.append(style, wrap);

    insertBtn.addEventListener('click', evt => {
      evt.preventDefault();
      evt.stopPropagation();
      this.latestState?.onInsertTools();
    });
    drawerBtn.addEventListener('click', evt => {
      evt.preventDefault();
      evt.stopPropagation();
      this.latestState?.onOpenSidebar();
    });

    this.host = host;
    this.root = shadow;
    this.insertBtn = insertBtn;
    this.drawerBtn = drawerBtn;
    this.dotEl = dotEl;
    this.labelEl = labelEl;
    this.authBadgeEl = authBadgeEl;
    this.countdownEl = countdownEl;
    this.renderCountdown();
  }

  private renderCountdown(): void {
    if (!this.countdownEl) return;
    if (this.countdownSeconds === null) {
      this.countdownEl.style.display = 'none';
      this.countdownEl.textContent = '';
      return;
    }
    this.countdownEl.style.display = 'inline-block';
    this.countdownEl.textContent = `⏱ ${this.countdownSeconds.toFixed(1)}s`;
  }

  /**
   * Imperative fast path for the auto-run countdown. Called on every tick, so
   * it deliberately bypasses `sync()` to keep the ticker off React's render
   * path (and out of the MutationObserver effect's dependency list).
   */
  setCountdown(seconds: number | null): void {
    this.countdownSeconds = seconds;
    this.renderCountdown();
  }

  sync(state: InlineChipRenderState): void {
    this.latestState = state;
    const target = resolveInlineMountTarget(state.anchor);
    if (!state.enabled || !target || !target.isConnected) {
      this.unmount();
      return;
    }

    this.ensureDom();
    if (!this.host) return;
    this.host.setAttribute('data-theme', state.theme ?? 'light');

    if (this.host.parentElement !== target) {
      target.appendChild(this.host);
    }

    if (this.dotEl) {
      this.dotEl.className = `dot ${state.status}`;
    }
    if (this.labelEl) {
      this.labelEl.textContent = `MCP ${state.enabledCount}/${state.totalCount}`;
    }
    if (this.authBadgeEl) {
      if (state.pendingAuthCount > 0) {
        this.authBadgeEl.style.display = 'inline-block';
        this.authBadgeEl.textContent = `${state.pendingAuthCount} Auth`;
      } else {
        this.authBadgeEl.style.display = 'none';
      }
    }
    // A remount (SPA rerender) must not drop an in-flight countdown badge.
    this.renderCountdown();
    if (this.insertBtn && this.drawerBtn) {
      this.insertBtn.disabled = false;
      this.drawerBtn.disabled = false;
    }
  }

  unmount(): void {
    if (this.host?.parentElement) {
      this.host.parentElement.removeChild(this.host);
    }
  }
}
