// npm run seed: fills a database with demo data so the app can be tried in
// 30 seconds. It wipes the target database first, so it asks before running
// (readline, a core module) and refuses NODE_ENV=production.
// Seeding a remote database (the live demo on Atlas) needs `--remote` AND
// typing the database name back, so a .env pointing at Atlas can't be wiped
// by accident.
import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import config from '../src/config/index.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { registerModels, User, Workspace, Board, List, Card, Comment, Activity } from '../src/models/index.js';
import { STEP } from '../src/lib/positions.js';

// Public demo logins (shown in the README). The domain is never emailed.
export const DEMO = {
  owner: { name: 'Olivia Owner', email: 'owner@tasksync.demo', password: 'Owner#Demo2026' },
  member: { name: 'Max Member', email: 'member@tasksync.demo', password: 'Member#Demo2026' },
  viewer: { name: 'Vera Viewer', email: 'viewer@tasksync.demo', password: 'Viewer#Demo2026' }
};

const DAY = 86_400_000;
function days(n, now) { return new Date(now + n * DAY); }

// [list index, title, fields] per board. Assignees: 'o' owner, 'm' member.
const BOARDS = [
  {
    title: 'Website relaunch', color: 'blue', description: 'New marketing site, launching next month.',
    lists: ['Backlog', 'To do', 'Doing', 'Review', 'Done'],
    cards: [
      [0, 'Collect customer quotes', { priority: 'low', labels: [{ name: 'content', color: 'purple' }] }],
      [0, 'Plan blog migration', { description: 'Export old posts, keep their URLs working with redirects.' }],
      [1, 'Write homepage copy', { priority: 'high', due: -2, assignees: ['m'], labels: [{ name: 'content', color: 'purple' }], checklist: [['Headline', true], ['Hero paragraph', false], ['Call to action', false]] }],
      [1, 'Choose hero image', { due: 3, assignees: ['o'], labels: [{ name: 'design', color: 'pink' }] }],
      [1, 'Set up analytics', { priority: 'medium', due: 6, assignees: ['m'] }],
      [2, 'Build pricing page', { priority: 'urgent', due: -1, assignees: ['m', 'o'], labels: [{ name: 'frontend', color: 'blue' }], checklist: [['Plan table', true], ['Monthly / yearly toggle', true], ['Mobile layout', false]] }],
      [2, 'Fix contact form validation', { priority: 'high', due: 1, assignees: ['m'], labels: [{ name: 'bug', color: 'red' }] }],
      [3, 'Accessibility review', { priority: 'high', due: 2, assignees: ['o'], labels: [{ name: 'a11y', color: 'green' }] }],
      [4, 'Pick a colour palette', { done: true, assignees: ['o'], labels: [{ name: 'design', color: 'pink' }] }],
      [4, 'Register the domain', { done: true, due: -10, assignees: ['o'] }]
    ]
  },
  {
    title: 'Mobile app v2', color: 'purple', description: 'Offline mode and a new onboarding.',
    lists: ['To do', 'Doing', 'Done'],
    cards: [
      [0, 'Offline mode spike', { priority: 'high', due: 4, assignees: ['m'], labels: [{ name: 'research', color: 'teal' }] }],
      [0, 'Onboarding screens', { due: 9, labels: [{ name: 'design', color: 'pink' }] }],
      [1, 'Push notification settings', { priority: 'medium', due: -4, assignees: ['m'], labels: [{ name: 'backend', color: 'orange' }] }],
      [2, 'Crash on login (Android 14)', { done: true, priority: 'urgent', assignees: ['m'], labels: [{ name: 'bug', color: 'red' }] }]
    ]
  }
];

const COMMENTS = [
  ['Write homepage copy', 'o', 'Can we keep the headline under eight words?'],
  ['Write homepage copy', 'm', 'Yes, drafting two options today.'],
  ['Build pricing page', 'o', 'The yearly toggle looks great. Mobile next?'],
  ['Push notification settings', 'm', 'Blocked on the API change, should land Friday.']
];

function isLocal(uri) {
  return /^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(uri);
}

function databaseName(uri) {
  const match = uri.match(/\/([^/?]+)(\?|$)/);
  return match ? match[1] : '';
}

async function confirm() {
  if (config.isProduction) {
    console.error('Refusing to seed: NODE_ENV is production.');
    return false;
  }
  const remote = !isLocal(config.mongoUri);
  if (remote && !process.argv.includes('--remote')) {
    console.error('Refusing to seed a remote database. Use `npm run seed -- --remote` if you really mean it.');
    return false;
  }
  if (process.argv.includes('--yes') && !remote) return true;
  const rl = readline.createInterface({ input: stdin, output: stdout });
  try {
    const name = databaseName(config.mongoUri);
    if (remote) {
      const typed = await rl.question(`This will WIPE the remote database "${name}". Type its name to continue: `);
      return typed.trim() === name;
    }
    const answer = await rl.question(`This will wipe ${name}. Continue? (y/N) `);
    return answer.trim().toLowerCase() === 'y';
  } finally {
    rl.close();
  }
}

// Wipes and fills the connected database. Exported for the test.
export async function seed({ now = Date.now() } = {}) {
  registerModels();
  await Promise.all((await mongoose.connection.db.collections()).map(function empty(c) { return c.deleteMany({}); }));
  await Promise.all(Object.values(mongoose.models).map(function sync(model) { return model.syncIndexes(); }));

  // create() one by one: the password hook hashes each.
  const owner = await User.create(DEMO.owner);
  const member = await User.create(DEMO.member);
  const viewer = await User.create(DEMO.viewer);
  const people = { o: owner, m: member };

  const workspace = await Workspace.create({
    name: 'Acme Product Team',
    description: 'Demo workspace: Olivia owns it, Max is a member, Vera can only view.',
    createdBy: owner._id,
    members: [{ user: owner._id, role: 'owner' }, { user: member._id, role: 'member' }, { user: viewer._id, role: 'viewer' }]
  });

  const cardsByTitle = new Map();
  const activity = [];
  for (const spec of BOARDS) {
    const board = await Board.create({ workspace: workspace._id, title: spec.title, description: spec.description, color: spec.color, createdBy: owner._id });
    const lists = await List.insertMany(spec.lists.map(function list(title, i) { return { board: board._id, workspace: workspace._id, title, position: (i + 1) * STEP }; }));
    const perList = new Map();
    for (const [listIndex, title, fields] of spec.cards) {
      const count = (perList.get(listIndex) || 0) + 1;
      perList.set(listIndex, count);
      const creator = fields.assignees && fields.assignees[0] === 'm' ? member : owner;
      const card = await Card.create({
        board: board._id, workspace: workspace._id, list: lists[listIndex]._id, position: count * STEP,
        title, description: fields.description || '', priority: fields.priority || 'medium',
        dueDate: fields.due === undefined ? null : days(fields.due, now), done: Boolean(fields.done),
        assignees: (fields.assignees || []).map(function id(key) { return people[key]._id; }),
        labels: fields.labels || [],
        checklist: (fields.checklist || []).map(function item([text, done]) { return { text, done }; }),
        createdBy: creator._id
      });
      cardsByTitle.set(title, { card, board });
      activity.push({ board: board._id, workspace: workspace._id, actor: creator._id, actorName: creator.name, type: 'card.created', card: card._id, list: lists[listIndex]._id, summary: `${creator.name} added "${title}" to ${spec.lists[listIndex]}` });
    }
  }

  for (const [title, key, text] of COMMENTS) {
    const { card, board } = cardsByTitle.get(title);
    const author = people[key];
    await Comment.create({ card: card._id, board: board._id, workspace: workspace._id, author: author._id, text });
    await Card.updateOne({ _id: card._id }, { $inc: { commentCount: 1 } });
    activity.push({ board: board._id, workspace: workspace._id, actor: author._id, actorName: author.name, type: 'comment.created', card: card._id, summary: `${author.name} commented on "${title}": "${text}"` });
  }
  await Activity.insertMany(activity);

  return { users: 3, workspaces: 1, boards: BOARDS.length, cards: cardsByTitle.size, comments: COMMENTS.length };
}

async function main() {
  if (!(await confirm())) {
    console.log('Nothing changed.');
    process.exitCode = 1;
    return;
  }
  await connectDatabase();
  try {
    const counts = await seed();
    console.log(`Seeded ${databaseName(config.mongoUri)}:`, counts);
    console.log('Demo logins (password in brackets):');
    for (const person of Object.values(DEMO)) console.log(`  ${person.email} (${person.password})`);
  } finally {
    await disconnectDatabase();
  }
}

// fileURLToPath, not a string compare: import.meta.url encodes spaces as %20,
// and this project's folder has spaces.
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch(function onError(error) {
    console.error('Seeding failed:', error.message);
    process.exit(1);
  });
}
