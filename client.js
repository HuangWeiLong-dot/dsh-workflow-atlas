window.__ModuleLoader__.load({
  id: 'dsh-workflow-atlas',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useCallback } = React;

    const STAGE_LABEL = {
      align: { en: 'Brief', zh: '需求对齐' },
      branch: { en: 'Planning', zh: '规划中' },
      lead_review: { en: 'Review', zh: '预审' },
      human_plan: { en: 'Awaiting plan approval', zh: '待批准计划' },
      execute: { en: 'Executing', zh: '执行中' },
      deliver: { en: 'Awaiting acceptance', zh: '待最终验收' },
      retrospective: { en: 'Retrospective', zh: '复盘' },
      done: { en: 'Done', zh: '已完成' },
    };
    const COPY = {
      en: { title: 'Workflow Atlas', copy: 'Copy confirmation', copied: 'Copied', noRuns: '', hint: 'Send this line in chat to approve:' },
      zh: { title: 'Workflow Atlas', copy: '复制确认口令', copied: '已复制', noRuns: '', hint: '在对话中发送以下口令以确认：' },
    };

    function useLocale(ctx) {
      const locale = (() => { try { return ctx.get ? ctx.get('locale') : ctx.locale; } catch { return undefined; } })();
      const read = () => (locale?.getSnapshot?.().active ?? 'en').toLowerCase();
      const [lang, setLang] = useState(read);
      useEffect(() => {
        let off;
        try { off = locale?.subscribe?.(() => setLang(read())); } catch { /* ignore */ }
        return () => { if (typeof off === 'function') off(); };
      }, [locale]);
      return lang.startsWith('zh') ? 'zh' : 'en';
    }

    function AtlasDock(props) {
      const ctx = props.ctx;
      const sessionId = props.sessionId ?? props.session?.id ?? props.sessionId;
      const lang = useLocale(ctx);
      const t = COPY[lang];
      const [runs, setRuns] = useState([]);
      const [error, setError] = useState(null);
      const [copied, setCopied] = useState(null);

      const load = useCallback(async () => {
        if (!sessionId) return;
        try {
          const res = await fetch(`/workflow-atlas/runs?sessionId=${encodeURIComponent(sessionId)}`, { cache: 'no-store' });
          if (!res.ok) { setError(`HTTP ${res.status}`); return; }
          const data = await res.json();
          setRuns(Array.isArray(data) ? data : []);
          setError(null);
        } catch (e) { setError(e?.message ?? String(e)); }
      }, [sessionId]);

      useEffect(() => {
        load();
        const timer = setInterval(load, 4000);
        return () => clearInterval(timer);
      }, [load]);

      const copy = async (run) => {
        try { await navigator.clipboard.writeText(run.confirmation); setCopied(run.id); setTimeout(() => setCopied(null), 1500); } catch { /* clipboard unavailable */ }
      };

      if (!runs.length) return null;
      const styles = {
        card: { margin: '0 0 6px 0', padding: '8px 12px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '10px', background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)', fontSize: '12px', lineHeight: '1.5' },
        row: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' },
        dot: { width: '7px', height: '7px', borderRadius: '50%', flex: '0 0 auto' },
        title: { fontWeight: 600, color: 'var(--dsw-alias-label-primary)' },
        stage: { color: 'var(--dsw-alias-label-secondary)' },
        next: { color: 'var(--dsw-alias-label-secondary)', flexBasis: '100%' },
        confirm: { marginTop: '6px', padding: '6px 8px', borderRadius: '6px', border: '1px dashed var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-bg-layer-2)', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' },
        code: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', wordBreak: 'break-all', color: 'var(--dsw-alias-label-primary)' },
        button: { border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)', borderRadius: '6px', padding: '2px 8px', fontSize: '12px', cursor: 'pointer' },
        error: { color: 'var(--dsw-alias-state-error-primary)' },
      };
      const colorOf = (stage) => stage === 'human_plan' || stage === 'deliver' ? 'var(--dsw-alias-state-warn-primary)' : stage === 'done' ? 'var(--dsw-alias-state-success-primary)' : stage === 'align' ? 'var(--dsw-alias-state-idle-primary)' : 'var(--dsw-alias-brand-primary)';
      return h('div', { style: styles.card, role: 'status', 'aria-label': t.title },
        runs.map(run => h('div', { key: run.id, style: { display: 'flex', flexDirection: 'column', gap: '3px' } },
          h('div', { style: styles.row },
            h('span', { style: { ...styles.dot, background: colorOf(run.stage) } }),
            h('span', { style: styles.title }, t.title),
            h('span', { style: styles.stage }, `· ${(STAGE_LABEL[run.stage]?.[lang]) ?? run.stage}`),
            h('span', { style: { ...styles.stage, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '260px' } }, `· ${run.title}`),
            h('span', { style: styles.stage }, `· r${run.revision}`),
          ),
          h('div', { style: styles.next }, run.nextAction),
          run.confirmation ? h('div', { style: styles.confirm },
            h('span', null, t.hint),
            h('code', { style: styles.code }, run.confirmation),
            h('button', { type: 'button', style: styles.button, onClick: () => copy(run) }, copied === run.id ? t.copied : t.copy),
          ) : null,
        )),
        error ? h('div', { style: styles.error }, error) : null,
      );
    }

    function DockEntry(props) { return h(AtlasDock, { ...props }); }

    return {
      name: 'workflow-atlas-client',
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock', id: 'workflow-atlas-dock', order: 15,
          inject: (sessionId) => ({ sessionId, ctx }),
        }, DockEntry));
      },
    };
  },
});
