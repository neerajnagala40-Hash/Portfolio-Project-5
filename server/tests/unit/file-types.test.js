import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { detectFileType, safeFilename, contentDisposition } from '../../src/lib/file-types.js';

describe('detectFileType', function suite() {
  it('recognises the allowed types by their first bytes', function allowed() {
    assert.equal(detectFileType(Buffer.from('%PDF-1.7\n...')).type, 'application/pdf');
    assert.equal(detectFileType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])).type, 'image/png');
    assert.equal(detectFileType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0])).type, 'image/jpeg');
    assert.equal(detectFileType(Buffer.from('Meeting notes\n- ship it\twith tabs\r\n')).type, 'text/plain');
    assert.equal(detectFileType(Buffer.from('Ünïcödé text ✓')).type, 'text/plain');
  });

  it('refuses everything else, whatever it is called', function refused() {
    assert.equal(detectFileType(Buffer.from([0x4d, 0x5a, 0x90, 0x00])), null); // Windows .exe
    assert.equal(detectFileType(Buffer.from([0x50, 0x4b, 0x03, 0x04])), null); // zip / docx
    assert.equal(detectFileType(Buffer.from('text with a NUL\u0000byte')), null);
    assert.equal(detectFileType(Buffer.from([0xc3, 0x28])), null); // invalid UTF-8
    assert.equal(detectFileType(Buffer.alloc(0)), null);
  });
});

describe('filenames', function suite() {
  it('strips folders, quotes and control characters and fixes the extension', function safe() {
    assert.equal(safeFilename('../../etc/passwd', 'txt'), 'passwd.txt');
    assert.equal(safeFilename('C:\\Users\\me\\"evil"\r\n.pdf', 'pdf'), 'evil.pdf');
    assert.equal(safeFilename('photo.exe', 'png'), 'photo.png');
    assert.equal(safeFilename('', 'jpg'), 'file.jpg');
    assert.equal(safeFilename('a'.repeat(300) + '.txt', 'txt').length, 114);
  });

  it('builds a Content-Disposition with an ASCII fallback and the UTF-8 name', function header() {
    assert.equal(contentDisposition('Résumé.pdf'), 'attachment; filename="R_sum_.pdf"; filename*=UTF-8\'\'R%C3%A9sum%C3%A9.pdf');
  });
});
