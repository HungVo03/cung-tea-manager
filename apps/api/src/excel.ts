import { strToU8, zipSync } from 'fflate'
type Cell = string | number | boolean | null | undefined
const xml = (value: string) =>
  value
    .replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c] ?? c,
    )
    // biome-ignore lint/suspicious/noControlCharactersInRegex: XML 1.0 requires removing these control characters.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
export function xlsx(tabs: { name: string; rows: Cell[][] }[]) {
  const content: Record<string, Uint8Array> = {}
  const add = (key: string, value: string) => {
    content[key] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${value}`)
  }
  add(
    '[Content_Types].xml',
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${tabs.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
  )
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  add(
    '_rels/.rels',
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  )
  add(
    'xl/_rels/workbook.xml.rels',
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${tabs.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
  )
  add(
    'xl/workbook.xml',
    `<workbook xmlns="${ns}" xmlns:r="${rel.slice(0, -1)}"><sheets>${tabs.map((t, i) => `<sheet name="${xml(t.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
  )
  for (const [i, t] of tabs.entries()) {
    add(
      `xl/worksheets/sheet${i + 1}.xml`,
      `<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="12" width="25" customWidth="1"/></cols><sheetData>${t.rows.map((row, j) => `<row r="${j + 1}">${row.map((cell) => (typeof cell === 'number' ? `<c><v>${cell}</v></c>` : `<c t="inlineStr"><is><t xml:space="preserve">${xml(String(cell ?? ''))}</t></is></c>`)).join('')}</row>`).join('')}</sheetData></worksheet>`,
    )
  }
  return zipSync(content)
}
