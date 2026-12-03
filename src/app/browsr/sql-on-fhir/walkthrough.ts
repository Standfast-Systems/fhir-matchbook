import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterEveryRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { DATA, RESOURCE_TYPES, VIEWS, XWALK, type AddrKeyword, type ResourceType } from '../../../core/sof/examples';
import { jsonLines, type JsonLine } from '../../../core/sof/json-lines';
import { LEGACY, sqlSegments, type SqlSegment } from '../../../core/sof/legacy';
import type { Select } from '../../../core/sof/runner';
import {
  START,
  compute,
  coverage,
  decodeFocus,
  highlight,
  label,
  notesFor,
  usage,
  type ComputedView,
  type Focus,
  type WalkState,
} from '../../../core/sof/walk';
import { codeSplit } from './code-split';

/** One line of a ViewDefinition as the page prints it: shortened, one column per line. */
interface DefLine {
  kind: 'txt' | 'where' | 'col' | 'each';
  text?: string;
  value?: string;
  col?: string;
  path?: string;
  keyword?: AddrKeyword;
  switchable?: boolean;
}

/** The SQL split into lines, each with its indent, so a wrapped line can hang under its own start. */
function sqlLines(segs: SqlSegment[]): { indent: number; segs: SqlSegment[] }[] {
  const lines: { indent: number; segs: SqlSegment[] }[] = [{ indent: 0, segs: [] }];
  for (const seg of segs)
    seg.text.split('\n').forEach((piece, n) => {
      if (n) lines.push({ indent: 0, segs: [] });
      const line = lines[lines.length - 1];
      let text = piece;
      // Spaces before a line's first text are its indent, even when they arrive in pieces.
      if (!line.segs.length) {
        const lead = text.length - text.trimStart().length;
        line.indent += lead;
        text = text.slice(lead);
      }
      if (text) line.segs.push({ ...seg, text });
    });
  return lines;
}

/** The five-stage walkthrough: resource → ViewDefinition → view rows → mapping SQL → old table. */
@Component({
  selector: 'app-sof-walkthrough',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './walkthrough.html',
  styleUrl: './walkthrough.scss',
  host: {
    '(mouseover)': 'onOver($event)',
    '(mouseout)': 'onOut($event)',
    '(click)': 'onClick($event)',
    '(focusin)': 'onFocusIn($event)',
    '(focusout)': 'onFocusOut($event)',
    '(keydown)': 'onKey($event)',
  },
})
export class SofWalkthrough {
  /** Tag v3 additions while v3 is in ballot. */
  readonly v3Tag = input(true);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly types = RESOURCE_TYPES;
  protected readonly state = signal<WalkState>(START);
  /** Pinned by click, tap or Enter. */
  private readonly pin = signal<Focus | null>(null);
  /** Pointed at or focused, not pinned. */
  private readonly preview = signal<Focus | null>(null);

  protected readonly model = computed(() => compute(this.state()));
  protected readonly use = computed(() => usage(this.model()));
  protected readonly count = computed(() => coverage(this.model(), this.use()));
  protected readonly lines = computed<JsonLine[]>(() => jsonLines(this.model().res, { nested: true }));
  protected readonly hl = computed(() => highlight(this.model(), this.preview() ?? this.pin()));
  protected readonly skips = computed(() => this.model().views.filter((v) => this.model().res.id in v.result.skipped));
  protected readonly records = computed(() => DATA[this.state().tab]);
  protected readonly xwalk = XWALK;
  protected readonly code = codeSplit;
  protected readonly label = label;

  /** Each resource type's views and old tables, for the tabs. */
  protected readonly flows = RESOURCE_TYPES.map((rt) => {
    const vs = VIEWS.filter((v) => v.def.resource === rt);
    return {
      rt,
      views: vs.map((v) => ({ key: v.key, color: v.color })),
      tables: vs.map((v) => ({ name: LEGACY.find((t) => t.view === v.key)?.name ?? '', color: v.color })),
    };
  });

  /** Each old table with its SQL and the rows the shown record loads into it. */
  protected readonly legacy = computed(() =>
    this.model().legacy.map((t) => ({
      t,
      sql: sqlLines(sqlSegments(t)),
      rows: t.rows.filter((r) => r.res === this.model().res.id),
    })),
  );

  /** What to notice, from what the views and the SQL did. */
  protected readonly notes = computed(() => this.model().legacy.flatMap((t) => notesFor(t, this.state().addr)));

  /** Views whose parts are lit up: the trace line adds what to notice about each. */
  protected readonly litViews = computed(() => {
    const hot = [...this.hl().hot];
    return this.model().views.filter((v) => hot.some((k) => k.startsWith('vc:' + v.key + '.') || k === 'w:' + v.key));
  });

  /** Which group's item has the one tab stop, by group name. */
  private readonly active = new Map<string, string>();

  constructor() {
    const want = this.route.snapshot.queryParamMap.get('resource');
    const tab = RESOURCE_TYPES.find((t) => t.toLowerCase() === want?.toLowerCase());
    if (tab) this.state.update((s) => ({ ...s, tab }));
    afterEveryRender(() => this.fixTabStops());
  }

  // ---------- state changes ----------

  protected pickTab(tab: ResourceType) {
    if (tab === this.state().tab) return;
    this.state.update((s) => ({ ...s, tab }));
    this.reset();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { resource: tab.toLowerCase() },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected pickRecord(id: string) {
    this.state.update((s) => ({ ...s, sel: { ...s.sel, [s.tab]: id } }));
    this.reset();
  }

  protected pickAddr(addr: AddrKeyword) {
    this.state.update((s) => ({ ...s, addr }));
    this.reset();
  }

  private reset() {
    this.pin.set(null);
    this.preview.set(null);
  }

  // ---------- tracing: hover previews, click / tap / Enter pins, Escape releases ----------

  private target(e: Event): HTMLElement | null {
    const el = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-t]');
    return el && this.host.contains(el) ? el : null;
  }

  protected onOver(e: MouseEvent) {
    const el = this.target(e);
    if (el) this.preview.set(decodeFocus(el.dataset['t'] ?? ''));
  }

  protected onOut(e: MouseEvent) {
    const to = (e.relatedTarget as HTMLElement | null)?.closest('[data-t]');
    if (!to || !this.host.contains(to)) this.preview.set(null);
  }

  protected onClick(e: MouseEvent) {
    if ((e.target as HTMLElement).closest('button')) return;
    const el = this.target(e);
    if (el) this.toggle(el);
  }

  private toggle(el: HTMLElement) {
    const f = decodeFocus(el.dataset['t'] ?? '');
    const same = JSON.stringify(f) === JSON.stringify(this.pin());
    this.pin.set(same ? null : f);
    // On touch, the tap's hover would otherwise keep the old preview lit.
    this.preview.set(null);
  }

  protected onFocusIn(e: FocusEvent) {
    const el = this.target(e);
    if (!el) return;
    this.preview.set(decodeFocus(el.dataset['t'] ?? ''));
    this.moveStop(el);
  }

  protected onFocusOut(e: FocusEvent) {
    const to = (e.relatedTarget as HTMLElement | null)?.closest('[data-t]');
    if (!to || !this.host.contains(to)) this.preview.set(null);
  }

  protected onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      if (this.pin() || this.preview()) e.stopPropagation();
      this.reset();
      return;
    }
    const el = this.target(e);
    if (!el) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.toggle(el);
      return;
    }
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: -Infinity, End: Infinity }[e.key];
    if (step === undefined) return;
    const group = el.closest<HTMLElement>('[data-group]');
    if (!group) return;
    const items = [...group.querySelectorAll<HTMLElement>('[data-t]')];
    const at = items.indexOf(el);
    const next =
      step === -Infinity ? 0 : step === Infinity ? items.length - 1 : Math.min(items.length - 1, Math.max(0, at + step));
    e.preventDefault();
    items[next]?.focus();
  }

  // ---------- one tab stop per stage: Tab moves between stages, arrows within one ----------

  private moveStop(el: HTMLElement) {
    const group = el.closest<HTMLElement>('[data-group]');
    if (!group) return;
    for (const it of group.querySelectorAll<HTMLElement>('[data-t][tabindex="0"]')) it.tabIndex = -1;
    el.tabIndex = 0;
    this.active.set(group.dataset['group'] ?? '', el.dataset['t'] ?? '');
  }

  private fixTabStops() {
    for (const group of this.host.querySelectorAll<HTMLElement>('[data-group]')) {
      const items = [...group.querySelectorAll<HTMLElement>('[data-t]')];
      if (!items.length) continue;
      const want = this.active.get(group.dataset['group'] ?? '');
      const stop = items.find((i) => i.dataset['t'] === want) ?? items[0];
      for (const it of items) it.tabIndex = it === stop ? 0 : -1;
    }
  }

  // ---------- template helpers ----------

  protected hot(key: string): boolean {
    return this.hl().hot.has(key);
  }

  protected valClass(key: string): string {
    const u = this.use().get(key);
    const h = this.hl();
    const cls = ['jv'];
    if (u?.out.length) cls.push('out', ...(u.out.length > 1 ? ['two'] : []));
    else if (u?.read.length) cls.push('rdonly');
    if (h.jsonHot.has(key)) cls.push('hot');
    else if (h.jsonRead.has(key)) cls.push('rd');
    return cls.join(' ');
  }

  protected valStyle(key: string): Record<string, string> {
    const u = this.use().get(key);
    const cs = u?.out.length ? u.out : (u?.read ?? []);
    return cs.length ? { '--c1': `var(--mb-v${cs[0]})`, '--c2': `var(--mb-v${cs[1] ?? cs[0]})` } : {};
  }

  protected lineLive(line: JsonLine): boolean {
    return line.parts.some((p) => p.kind === 'val' && !!this.use().get(p.key));
  }

  protected lineCtx(line: JsonLine): boolean {
    const ctx = this.hl().ctx;
    return ctx.size > 0 && line.blocks.some((b) => ctx.has(b));
  }

  /** The shown record's rows in a view, with their place among all the view's rows. */
  protected viewRows(v: ComputedView) {
    return v.result.rows.map((r, n) => ({ r, n })).filter((x) => x.r.res === this.model().res.id);
  }

  /** A column name in pieces, each ending at an underscore: it may break there when its cell is narrow. */
  protected brk(name: string): string[] {
    return name.split(/(?<=_)/);
  }

  protected rowsLabel(n: number): string {
    return n === 1 ? '1 row' : n + ' rows';
  }

  /** The recipe, shortened: the resource, any where, then each select's columns under its keyword. */
  protected defLines(v: ComputedView): DefLine[] {
    const out: DefLine[] = [{ kind: 'txt', text: 'resource: ', value: v.def.resource }];
    if (v.def.where) {
      out.push({ kind: 'txt', text: 'where:' });
      for (const w of v.def.where) out.push({ kind: 'where', path: w.path });
    }
    const sel = (s: Select) => {
      const keyword: AddrKeyword | null = s.forEach ? 'forEach' : s.forEachOrNull ? 'forEachOrNull' : null;
      if (keyword)
        out.push({ kind: 'each', keyword, value: s.forEach ?? s.forEachOrNull, switchable: v.key === 'patient_addresses' });
      else out.push({ kind: 'txt', text: 'column:' });
      for (const c of s.column ?? []) out.push({ kind: 'col', col: c.name, path: c.path });
    };
    for (const s of v.def.select) sel(s);
    return out;
  }

  protected cell(v: unknown): string {
    return v === null || v === undefined ? 'NULL' : String(v);
  }
}
