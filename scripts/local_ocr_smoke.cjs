/* Real native OCR test; no network or database. */
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {extractSections} = require('../dist/services/textExtractionService');
(async () => {
  const pages = await extractSections(readFileSync(process.argv[2]), 'application/pdf');
  assert.equal(pages.length,4);
  for (const [n, fact] of [[1,'1731'],[2,'47 days'],[4,'29 June']]) {
    assert.equal(pages[n-1].page,n);
    assert.ok(pages[n-1].text.includes(fact), 'Missing fact on page '+n);
  }
  await assert.rejects(
    extractSections(readFileSync(process.argv[3]), 'application/pdf'),
    /more than 12 text-empty pages/
  );
  console.log('PASS image-only PDF OCR, 3 page-specific facts, and oversized scan rejection');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
