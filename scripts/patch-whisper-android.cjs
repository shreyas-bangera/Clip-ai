const fs = require('node:fs');
const path = require('node:path');

const source = path.join(__dirname, '../node_modules/whisper.rn/android/src/main/java/com/rnwhisper/RNWhisper.java');
const original = fs.readFileSync(source, 'utf8');
const edits = [
  ['import java.util.HashMap;\nimport java.util.Random;', 'import java.util.HashMap;\nimport java.util.Map;\nimport java.util.concurrent.ConcurrentHashMap;\nimport java.util.Random;'],
  ['private HashMap<AsyncTask, String> tasks = new HashMap<>();',
    'private final ConcurrentHashMap<AsyncTask, String> tasks = new ConcurrentHashMap<>();'],
  ['for (AsyncTask task : tasks.keySet()) {\n            if (tasks.get(task).equals("transcribeFile-" + id) || tasks.get(task).equals("transcribeData-" + id)) {\n              task.get();',
    'for (Map.Entry<AsyncTask, String> entry : tasks.entrySet()) {\n            if (entry.getValue().equals("transcribeFile-" + id) || entry.getValue().equals("transcribeData-" + id)) {\n              entry.getKey().get();'],
  ['          AsyncTask completionTask = null;\n          for (AsyncTask task : tasks.keySet()) {\n            if (tasks.get(task).equals("transcribeFile-" + contextId) || tasks.get(task).equals("transcribeData-" + contextId)) {\n              task.get();',
    '          for (Map.Entry<AsyncTask, String> entry : tasks.entrySet()) {\n            if (entry.getValue().equals("transcribeFile-" + id) || entry.getValue().equals("transcribeData-" + id)) {\n              entry.getKey().get();'],
];
let patched = original;
for (const [before, after] of edits) {
  if (patched.includes(before)) {
    patched = patched.replace(before, after);
  } else if (!patched.includes(after)) {
    throw new Error('The Whisper Android source changed. Review the task-map patch.');
  }
}
if (patched !== original) fs.writeFileSync(source, patched);
