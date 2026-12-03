// Dùng: node import-csv.js <file.csv>  -> ghi đè questions.json
// Cột CSV: STT, Nhóm, Câu hỏi, Đáp án A-D, Đáp án đúng (A-D), Giải thích, Trích dẫn APA 7, Tài liệu tham khảo, Mức độ đối chiếu, Căn cứ và lưu ý (dùng làm nguồn)
const fs = require('fs'), path = require('path');
const file = process.argv[2];
if (!file) throw new Error('Thiếu đường dẫn file CSV');

const text = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
const rows = []; let row = [], cell = '', quoted = false;
for (let i = 0; i < text.length; i++) {
  const c = text[i];
  if (quoted) {
    if (c !== '"') cell += c;
    else if (text[i + 1] === '"') { cell += '"'; i++; }
    else quoted = false;
  } else if (c === '"') quoted = true;
  else if (c === ',') { row.push(cell); cell = ''; }
  else if (c === '\n' || c === '\r') {
    if (c === '\r' && text[i + 1] === '\n') i++;
    row.push(cell); cell = ''; rows.push(row); row = [];
  } else cell += c;
}
if (cell || row.length) { row.push(cell); rows.push(row); }

const out = rows.slice(1).filter(r => r[2]?.trim()).map((r, i) => {
  const answer = 'ABCD'.indexOf((r[7] || '').trim().toUpperCase());
  if (answer < 0) throw new Error(`Dòng ${i + 2}: đáp án đúng "${r[7]}" không hợp lệ`);
  return { q: r[2].trim(), options: r.slice(3, 7).map(s => s.trim()), answer, explain: (r[8] || '').trim(), cite: 'Giáo trình tư tưởng Hồ Chí Minh (2019), ' + (r[12] || '').trim() };
});
fs.writeFileSync(path.join(__dirname, 'questions.json'), JSON.stringify(out, null, 2) + '\n');
console.log(`Đã nhập ${out.length} câu`);
