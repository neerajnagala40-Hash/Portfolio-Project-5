import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { team } from '../helpers/api.js';
import { createBoard, loadBoard, createCard } from '../helpers/boards.js';
import { waitFor } from '../helpers/wait.js';
import { Activity, Card, Comment } from '../../src/models/index.js';

function fileForm(bytes, name, type = 'application/octet-stream') {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type }), name);
  return form;
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

describe('card details: checklist, comments, attachments, activity', function suite() {
  let server;
  let cast;
  let board;
  let lists;
  let card;
  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });
  beforeEach(async function reset() {
    await clearDatabase();
    cast = await team(server.baseUrl);
    board = await createBoard(cast.owner, cast.workspace.id, { title: 'Launch' });
    lists = (await loadBoard(cast.owner, board.id)).lists;
    card = await createCard(cast.member, lists[0].id, { title: 'Write release notes' });
  });

  it('adds, ticks, edits and removes checklist items atomically', async function checklist() {
    const { member, viewer } = cast;
    const base = `/api/cards/${card.id}/checklist`;
    const one = await member.client.post(base, { token: member.token, json: { text: 'Draft' } });
    assert.equal(one.status, 201);
    const itemId = one.body.card.checklist[0].id;
    // Two different items changed at the same time: neither change is lost.
    const two = await member.client.post(base, { token: member.token, json: { text: 'Review' } });
    const secondId = two.body.card.checklist[1].id;
    await Promise.all([
      member.client.patch(`${base}/${itemId}`, { token: member.token, json: { done: true } }),
      member.client.patch(`${base}/${secondId}`, { token: member.token, json: { text: 'Peer review' } })
    ]);
    const saved = await Card.findById(card.id);
    assert.equal(saved.checklist[0].done, true);
    assert.equal(saved.checklist[1].text, 'Peer review');

    assert.equal((await member.client.patch(`${base}/${itemId}`, { token: member.token, json: {} })).status, 400);
    assert.equal((await viewer.client.post(base, { token: viewer.token, json: { text: 'x' } })).status, 403);
    const removed = await member.client.delete(`${base}/${itemId}`, { token: member.token });
    assert.equal(removed.body.card.checklist.length, 1);
    assert.equal((await member.client.delete(`${base}/${itemId}`, { token: member.token })).status, 404);
  });

  it('caps the checklist at 50 items', async function cap() {
    await Card.updateOne({ _id: card.id }, { $set: { checklist: Array.from({ length: 50 }, function item(_, i) { return { text: `item ${i}` }; }) } });
    const response = await cast.member.client.post(`/api/cards/${card.id}/checklist`, { token: cast.member.token, json: { text: 'one too many' } });
    assert.equal(response.status, 409);
  });

  it('pages comments newest first and keeps the card\'s counter right', async function comments() {
    const { owner, member } = cast;
    for (let i = 1; i <= 3; i += 1) {
      const response = await member.client.post(`/api/cards/${card.id}/comments`, { token: member.token, json: { text: `Comment ${i}` } });
      assert.equal(response.status, 201);
      assert.equal(response.body.commentCount, i);
      assert.equal(response.body.comment.author.name, 'Max Member');
    }
    const page = await owner.client.get(`/api/cards/${card.id}/comments?limit=2`, { token: owner.token });
    assert.deepEqual(page.body.comments.map(function t(c) { return c.text; }), ['Comment 3', 'Comment 2']);
    assert.equal(page.body.meta.total, 3);
    assert.equal(page.body.meta.hasNextPage, true);
    // Ten comments at once: the $inc counter counts every one.
    await Promise.all(Array.from({ length: 10 }, function post(_, i) {
      return member.client.post(`/api/cards/${card.id}/comments`, { token: member.token, json: { text: `burst ${i}` } });
    }));
    assert.equal((await Card.findById(card.id)).commentCount, 13);
  });

  it('lets authors edit, authors and owners delete, and viewers only read', async function commentRights() {
    const { owner, member, viewer } = cast;
    const created = await member.client.post(`/api/cards/${card.id}/comments`, { token: member.token, json: { text: 'Mine' } });
    const commentId = created.body.comment.id;
    assert.equal((await viewer.client.post(`/api/cards/${card.id}/comments`, { token: viewer.token, json: { text: 'Hi' } })).status, 403);
    assert.equal((await viewer.client.get(`/api/cards/${card.id}/comments`, { token: viewer.token })).status, 200);
    assert.equal((await owner.client.patch(`/api/comments/${commentId}`, { token: owner.token, json: { text: 'Owner words' } })).status, 403);
    const edited = await member.client.patch(`/api/comments/${commentId}`, { token: member.token, json: { text: 'Mine, edited' } });
    assert.ok(edited.body.comment.editedAt);

    const ownerComment = await owner.client.post(`/api/cards/${card.id}/comments`, { token: owner.token, json: { text: 'Owner' } });
    assert.equal((await member.client.delete(`/api/comments/${ownerComment.body.comment.id}`, { token: member.token })).status, 403);
    assert.equal((await owner.client.delete(`/api/comments/${commentId}`, { token: owner.token })).status, 204);
    assert.equal((await Card.findById(card.id)).commentCount, 1);
  });

  it('stores an attachment in GridFS and downloads it as an attachment with the detected type', async function attach() {
    const { member, viewer } = cast;
    const uploaded = await member.client.post(`/api/cards/${card.id}/attachments`, { token: member.token, body: fileForm(PNG, '../../screen shot.exe', 'text/html') });
    assert.equal(uploaded.status, 201);
    const attachment = uploaded.body.attachment;
    assert.equal(attachment.filename, 'screen shot.png');
    assert.equal(attachment.contentType, 'image/png');
    assert.equal(attachment.size, PNG.length);

    const download = await viewer.client.get(`/api/cards/${card.id}/attachments/${attachment.id}`, { token: viewer.token });
    assert.equal(download.status, 200);
    assert.equal(download.headers.get('content-type'), 'image/png');
    assert.match(download.headers.get('content-disposition'), /^attachment; filename="screen shot.png"/);
    assert.deepEqual(Buffer.from(download.body), PNG);

    assert.equal((await viewer.client.delete(`/api/cards/${card.id}/attachments/${attachment.id}`, { token: viewer.token })).status, 403);
    const removed = await member.client.delete(`/api/cards/${card.id}/attachments/${attachment.id}`, { token: member.token });
    assert.equal(removed.body.card.attachments.length, 0);
    assert.equal(await mongoose.connection.db.collection('attachments.files').countDocuments(), 0);
  });

  it('refuses disguised, oversized and missing files, and viewers before reading the upload', async function refused() {
    const { member, viewer } = cast;
    const path = `/api/cards/${card.id}/attachments`;
    const exe = await member.client.post(path, { token: member.token, body: fileForm(Buffer.from([0x4d, 0x5a, 0x90, 0, 0, 0]), 'invoice.pdf', 'application/pdf') });
    assert.equal(exe.status, 415);
    const big = await member.client.post(path, { token: member.token, body: fileForm(Buffer.alloc(5 * 1024 * 1024 + 1, 0x41), 'big.txt') });
    assert.equal(big.status, 413);
    const none = await member.client.post(path, { token: member.token, body: new FormData() });
    assert.equal(none.status, 400);
    const asViewer = await viewer.client.post(path, { token: viewer.token, body: fileForm(PNG, 'a.png') });
    assert.equal(asViewer.status, 403);
    assert.equal(await mongoose.connection.db.collection('attachments.files').countDocuments(), 0);
  });

  it('deletes a card\'s comments and files with it', async function cascade() {
    const { member } = cast;
    await member.client.post(`/api/cards/${card.id}/comments`, { token: member.token, json: { text: 'Bye' } });
    await member.client.post(`/api/cards/${card.id}/attachments`, { token: member.token, body: fileForm(Buffer.from('notes'), 'notes.txt') });
    assert.equal((await member.client.delete(`/api/cards/${card.id}`, { token: member.token })).status, 204);
    assert.equal(await Comment.countDocuments(), 0);
    assert.equal(await mongoose.connection.db.collection('attachments.files').countDocuments(), 0);
  });

  it('records every change in the board\'s activity log, newest first', async function activity() {
    const { owner, member } = cast;
    await member.client.post(`/api/cards/${card.id}/move`, { token: member.token, json: { listId: lists[1].id, index: 0 } });
    await member.client.patch(`/api/cards/${card.id}`, { token: member.token, json: { assignees: [owner.user.id], priority: 'high' } });
    await member.client.post(`/api/cards/${card.id}/comments`, { token: member.token, json: { text: 'Started' } });
    await waitFor(async function written() { return (await Activity.countDocuments()) >= 4; });

    const log = await owner.client.get(`/api/boards/${board.id}/activity`, { token: owner.token });
    const lines = log.body.activity.map(function s(a) { return a.summary; });
    assert.deepEqual(lines, [
      'Max Member commented on "Write release notes": "Started"',
      'Max Member set the priority of "Write release notes" to high; assigned Olivia Owner to "Write release notes"',
      'Max Member moved "Write release notes" from To do to Doing',
      'Max Member added "Write release notes" to To do'
    ]);
    const forCard = await owner.client.get(`/api/boards/${board.id}/activity?cardId=${card.id}&limit=1`, { token: owner.token });
    assert.equal(forCard.body.activity.length, 1);
    assert.equal(forCard.body.meta.total, 4);
  });
});
