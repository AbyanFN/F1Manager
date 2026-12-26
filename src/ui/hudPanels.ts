/**
 * Shared HUD panel controller (task 02-panels).
 *
 * One controller owns open/close state for every registered HUD panel:
 *  - tapping a trigger opens its panel, tapping the same trigger closes it,
 *    tapping another trigger switches panels (one panel open at a time);
 *  - tapping the track/outside or pressing Escape closes the active panel;
 *  - clicks inside panel content never bubble out to the track;
 *  - `aria-expanded` on every trigger stays in sync with its panel.
 *
 * The controller only applies visibility through the registered hooks. It never
 * touches simulation pause or speed.
 *
 * Registration example:
 *   const hudPanels = createHudPanels([
 *     {
 *       id: 'menu',
 *       panel: document.getElementById('hud-menu-panel')!,   // toggles `hidden`
 *       content: document.getElementById('hud-menu-panel')!, // optional inside area
 *       triggers: [document.getElementById('menu-btn')!],    // aria-expanded synced
 *       hooks: { setOpen, isOpen },                          // optional overrides
 *     },
 *   ]);
 *
 * Call `hudPanels.sync()` after external code changes a panel's visibility
 * directly, and `hudPanels.destroy()` to remove every listener it added.
 */

export interface HudPanelHooks {
  /** Apply the open state to the panel DOM. Default: toggle the `hidden` class. */
  setOpen: (open: boolean, panel: HTMLElement) => void;
  /** Read the current open state from the panel DOM. Default: `!panel.classList.contains('hidden')`. */
  isOpen: (panel: HTMLElement) => boolean;
}

export interface HudPanelDefinition {
  /** Stable panel id, e.g. `car`, `team`, `menu`. */
  id: string;
  /** Root element shown/hidden by the panel. */
  panel: HTMLElement;
  /**
   * Clickable region that belongs to the panel. Defaults to `panel` itself.
   * Taps inside it never leak to the track; taps on the panel root outside this
   * region (for example a dimmed backdrop) close the panel.
   */
  content?: HTMLElement | null;
  /** Elements that open/close/switch this panel. `aria-expanded` is kept in sync. */
  triggers?: HTMLElement[];
  /** Optional visibility hooks (defaults toggle/read the `hidden` class). */
  hooks?: Partial<HudPanelHooks>;
}

export interface HudPanelController {
  /** Open a panel, closing any other open panel first. */
  open(id: string): void;
  /** Close the active panel (if any). */
  close(): void;
  /** Close the panel if it is open, otherwise open it. */
  toggle(id: string): void;
  /** Whether the given panel is currently open. */
  isOpen(id: string): boolean;
  /** Id of the currently open panel, or `null`. */
  activeId(): string | null;
  /** Re-sync `aria-expanded` after external code changed panel visibility. */
  sync(): void;
  /** Remove every listener added by this controller. */
  destroy(): void;
}

export interface HudPanelControllerOptions {
  /** Set to `false` to disable the Escape shortcut. Default: enabled. */
  escapeKey?: boolean;
  /** Called whenever the active panel id changes (or becomes `null`). */
  onChange?: (activeId: string | null) => void;
}

interface ResolvedPanel {
  id: string;
  panel: HTMLElement;
  content: HTMLElement;
  triggers: HTMLElement[];
  setOpen: (open: boolean) => void;
  isOpen: () => boolean;
}

const defaultSetOpen: HudPanelHooks['setOpen'] = (open, panel) => {
  panel.classList.toggle('hidden', !open);
};

const defaultIsOpen: HudPanelHooks['isOpen'] = (panel) => !panel.classList.contains('hidden');

export function createHudPanels(
  definitions: HudPanelDefinition[],
  options: HudPanelControllerOptions = {},
): HudPanelController {
  const panels: ResolvedPanel[] = definitions.map((def) => {
    const hooks = def.hooks ?? {};
    const panel = def.panel;
    return {
      id: def.id,
      panel,
      content: def.content ?? panel,
      triggers: def.triggers ? [...def.triggers] : [],
      setOpen: hooks.setOpen ? (open) => hooks.setOpen!(open, panel) : (open) => defaultSetOpen(open, panel),
      isOpen: hooks.isOpen ? () => hooks.isOpen!(panel) : () => defaultIsOpen(panel),
    };
  });

  const cleanups: Array<() => void> = [];

  const findPanel = (id: string): ResolvedPanel => {
    const found = panels.find((p) => p.id === id);
    if (!found) throw new Error(`Unknown HUD panel: ${id}`);
    return found;
  };

  const activeId = (): string | null => panels.find((p) => p.isOpen())?.id ?? null;

  let lastActive: string | null = activeId();
  const sync = (): void => {
    for (const p of panels) {
      const open = p.isOpen();
      for (const trigger of p.triggers) trigger.setAttribute('aria-expanded', String(open));
    }
    const cur = activeId();
    if (cur !== lastActive) {
      lastActive = cur;
      options.onChange?.(cur);
    }
  };

  const close = (): void => {
    for (const p of panels) {
      if (p.isOpen()) p.setOpen(false);
    }
    sync();
  };

  const open = (id: string): void => {
    const target = findPanel(id);
    for (const p of panels) {
      if (p !== target && p.isOpen()) p.setOpen(false);
    }
    if (!target.isOpen()) target.setOpen(true);
    sync();
  };

  const toggle = (id: string): void => {
    const target = findPanel(id);
    if (target.isOpen()) {
      target.setOpen(false);
      sync();
    } else {
      open(id);
    }
  };

  for (const p of panels) {
    for (const trigger of p.triggers) {
      const onTriggerClick = (e: Event): void => {
        // Handle at the trigger itself so the tap never reaches track listeners.
        e.stopPropagation();
        toggle(p.id);
      };
      trigger.addEventListener('click', onTriggerClick);
      cleanups.push(() => trigger.removeEventListener('click', onTriggerClick));
    }

    const onPanelClick = (e: Event): void => {
      const target = e.target;
      const insideContent = target instanceof Node && p.content.contains(target);
      // Content taps stay inside the panel and never leak to the track.
      e.stopPropagation();
      if (!insideContent && p.isOpen()) {
        // Dimmed backdrop / panel background tap closes the panel.
        p.setOpen(false);
        sync();
      }
    };
    p.panel.addEventListener('click', onPanelClick);
    cleanups.push(() => p.panel.removeEventListener('click', onPanelClick));
  }

  const onDocumentClick = (e: Event): void => {
    const target = e.target;
    if (!(target instanceof Node)) return;
    for (const p of panels) {
      if (p.panel.contains(target)) return;
      if (p.triggers.some((trigger) => trigger.contains(target))) return;
    }
    if (activeId() !== null) close();
  };
  document.addEventListener('click', onDocumentClick);
  cleanups.push(() => document.removeEventListener('click', onDocumentClick));

  if (options.escapeKey !== false) {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && activeId() !== null) close();
    };
    document.addEventListener('keydown', onKeyDown);
    cleanups.push(() => document.removeEventListener('keydown', onKeyDown));
  }

  sync();

  return {
    open,
    close,
    toggle,
    isOpen: (id) => findPanel(id).isOpen(),
    activeId,
    sync,
    destroy: () => {
      for (const cleanup of cleanups.splice(0)) cleanup();
    },
  };
}
