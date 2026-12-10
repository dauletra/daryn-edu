interface CredentialRow {
  name: string
  email: string
  /** Absent for moderators (passwords are admin-only): the column is then left out. */
  password?: string
}

/**
 * Escapes text for HTML. Names come from user input (moderators, bulk import):
 * unescaped, `<img onerror=…>` in a name would run in the print window, which
 * shares the app's origin and the signed-in admin's session.
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Open a print-friendly window with student credentials and trigger window.print().
 * Pure function — no React/state dependency, safe to share between pages.
 */
export function printCredentials(className: string, students: CredentialRow[]): void {
  if (students.length === 0) return

  const withPasswords = students.some((s) => s.password)
  const rows = students
    .map(
      (s, i) =>
        `<tr><td>${i + 1}</td><td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.email)}</td>` +
        (withPasswords ? `<td>${escapeHtml(s.password ?? '—')}</td>` : '') +
        '</tr>'
    )
    .join('')

  const safeClassName = escapeHtml(className)

  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${safeClassName} — Кіру деректері</title>
<style>
  body { font-family: Arial, sans-serif; padding: 20px; }
  h2 { margin-bottom: 4px; }
  p { color: #666; margin-bottom: 16px; font-size: 14px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { border: 1px solid #ccc; padding: 6px 10px; text-align: left; }
  th { background: #f5f5f5; font-weight: 600; }
  td:first-child { width: 30px; text-align: center; }
  @media print { body { padding: 0; } }
</style></head><body>
<h2>${safeClassName}</h2>
<p>Оқушылардың кіру деректері</p>
<table><thead><tr><th>#</th><th>Аты-жөні</th><th>Email</th>${withPasswords ? '<th>Құпиясөз</th>' : ''}</tr></thead><tbody>${rows}</tbody></table>
</body></html>`

  const w = window.open('', '_blank')
  if (w) {
    w.document.write(html)
    w.document.close()
    // Printed from here, not by an inline script: the window inherits the app's
    // Content-Security-Policy, which forbids inline scripts
    w.focus()
    w.print()
  }
}
