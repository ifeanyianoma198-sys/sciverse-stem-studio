import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { CheckSquare, ClipboardList, Link2, NotebookPen, Plus, Trash2 } from 'lucide-react';
import { db } from '../lib/firebase';

type WorkspaceTab = 'notes' | 'resources' | 'polls' | 'tasks';

interface StudyRoomWorkspaceProps {
  roomId: string;
  userId: string;
  canModerate: boolean;
  roomClosed: boolean;
}

const tabClass = (active: boolean) =>
  `flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors ${
    active
      ? 'bg-[#22C55E] text-white'
      : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-[#141418]'
  }`;

export const StudyRoomWorkspace: React.FC<StudyRoomWorkspaceProps> = ({
  roomId,
  userId,
  canModerate,
  roomClosed,
}) => {
  const [tab, setTab] = useState<WorkspaceTab>('notes');
  const [note, setNote] = useState('');
  const [resources, setResources] = useState<any[]>([]);
  const [polls, setPolls] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [resourceTitle, setResourceTitle] = useState('');
  const [resourceUrl, setResourceUrl] = useState('');
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState('');
  const [taskTitle, setTaskTitle] = useState('');

  useEffect(() => {
    const unsubNote = onSnapshot(doc(db, 'study_rooms', roomId, 'workspace', 'shared-note'), (snap) => {
      setNote(String(snap.data()?.text || ''));
    });
    const unsubResources = onSnapshot(
      query(collection(db, 'study_rooms', roomId, 'workspaceResources'), orderBy('createdAtMs', 'desc')),
      (snap) => setResources(snap.docs.map((item) => ({ id: item.id, ...item.data() })))
    );
    const unsubPolls = onSnapshot(
      query(collection(db, 'study_rooms', roomId, 'workspacePolls'), orderBy('createdAtMs', 'desc')),
      (snap) => setPolls(snap.docs.map((item) => ({ id: item.id, ...item.data() })))
    );
    const unsubTasks = onSnapshot(
      query(collection(db, 'study_rooms', roomId, 'workspaceTasks'), orderBy('createdAtMs', 'desc')),
      (snap) => setTasks(snap.docs.map((item) => ({ id: item.id, ...item.data() })))
    );
    return () => {
      unsubNote();
      unsubResources();
      unsubPolls();
      unsubTasks();
    };
  }, [roomId]);

  const saveNote = async (text: string) => {
    setNote(text);
    if (!roomClosed && canModerate) {
      await setDoc(doc(db, 'study_rooms', roomId, 'workspace', 'shared-note'), {
        text,
        updatedAt: serverTimestamp(),
        updatedBy: userId,
      });
    }
  };

  const addResource = async () => {
    if (!resourceTitle.trim() || !resourceUrl.trim()) return;
    let url = resourceUrl.trim();
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    await setDoc(doc(collection(db, 'study_rooms', roomId, 'workspaceResources')), {
      title: resourceTitle.trim().slice(0, 120),
      url,
      createdBy: userId,
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    });
    setResourceTitle('');
    setResourceUrl('');
  };

  const createPoll = async () => {
    const options = pollOptions
      .split('\n')
      .map((option) => option.trim())
      .filter(Boolean)
      .slice(0, 8);
    if (!pollQuestion.trim() || options.length < 2) return;
    await setDoc(doc(collection(db, 'study_rooms', roomId, 'workspacePolls')), {
      question: pollQuestion.trim().slice(0, 200),
      options,
      votes: {},
      createdBy: userId,
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    });
    setPollQuestion('');
    setPollOptions('');
  };

  const vote = async (poll: any, optionIndex: number) => {
    await updateDoc(doc(db, 'study_rooms', roomId, 'workspacePolls', poll.id), {
      [`votes.${userId}`]: optionIndex,
    });
  };

  const addTask = async () => {
    if (!taskTitle.trim()) return;
    await setDoc(doc(collection(db, 'study_rooms', roomId, 'workspaceTasks')), {
      title: taskTitle.trim().slice(0, 180),
      completedBy: {},
      createdBy: userId,
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    });
    setTaskTitle('');
  };

  const toggleTask = async (task: any) => {
    await updateDoc(doc(db, 'study_rooms', roomId, 'workspaceTasks', task.id), {
      [`completedBy.${userId}`]: !Boolean(task.completedBy?.[userId]),
    });
  };

  const locked = roomClosed;

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-3.5 sm:p-4">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Study Workspace</h3>
          <p className="text-[11px] text-slate-500 dark:text-zinc-500">Notes, resources, polls and shared tasks</p>
        </div>
      </div>
      <div className="flex gap-1 overflow-x-auto p-1 rounded-xl bg-slate-100 dark:bg-[#141418] mb-3">
        <button type="button" onClick={() => setTab('notes')} className={tabClass(tab === 'notes')}><NotebookPen className="w-3.5 h-3.5" />Notes</button>
        <button type="button" onClick={() => setTab('resources')} className={tabClass(tab === 'resources')}><Link2 className="w-3.5 h-3.5" />Resources</button>
        <button type="button" onClick={() => setTab('polls')} className={tabClass(tab === 'polls')}><ClipboardList className="w-3.5 h-3.5" />Polls</button>
        <button type="button" onClick={() => setTab('tasks')} className={tabClass(tab === 'tasks')}><CheckSquare className="w-3.5 h-3.5" />Tasks</button>
      </div>

      {tab === 'notes' && (
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          onBlur={(event) => void saveNote(event.target.value)}
          disabled={!canModerate || locked}
          placeholder={canModerate ? 'Add shared session notes...' : 'Only hosts and moderators can edit shared notes.'}
          className="w-full min-h-36 resize-y rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#141418] p-3 text-sm text-slate-800 dark:text-zinc-100 outline-none focus:border-[#22C55E]"
        />
      )}

      {tab === 'resources' && (
        <div className="space-y-3">
          <div className="grid sm:grid-cols-[1fr_1fr_auto] gap-2">
            <input value={resourceTitle} onChange={(event) => setResourceTitle(event.target.value)} placeholder="Resource name" disabled={locked} className="rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#141418] px-3 py-2 text-sm" />
            <input value={resourceUrl} onChange={(event) => setResourceUrl(event.target.value)} placeholder="https://..." disabled={locked} className="rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#141418] px-3 py-2 text-sm" />
            <button type="button" onClick={() => void addResource()} disabled={locked} className="rounded-lg bg-[#22C55E] text-white px-3 py-2 text-xs font-bold disabled:opacity-50"><Plus className="w-4 h-4" /></button>
          </div>
          <div className="space-y-2">
            {resources.map((resource) => (
              <div key={resource.id} className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-[#27272A] px-3 py-2">
                <a href={resource.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sm font-bold text-[#16A34A] hover:underline">{resource.title}</a>
                {(canModerate || resource.createdBy === userId) && !locked && (
                  <button type="button" onClick={() => void deleteDoc(doc(db, 'study_rooms', roomId, 'workspaceResources', resource.id))} className="text-slate-400 hover:text-rose-500"><Trash2 className="w-4 h-4" /></button>
                )}
              </div>
            ))}
            {resources.length === 0 && <p className="text-xs text-slate-500 dark:text-zinc-500">No resources pinned yet.</p>}
          </div>
        </div>
      )}

      {tab === 'polls' && (
        <div className="space-y-3">
          <div className="grid gap-2">
            <input value={pollQuestion} onChange={(event) => setPollQuestion(event.target.value)} placeholder="Poll question" disabled={locked} className="rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#141418] px-3 py-2 text-sm" />
            <textarea value={pollOptions} onChange={(event) => setPollOptions(event.target.value)} placeholder={'Option 1\nOption 2\nOption 3'} disabled={locked} className="min-h-20 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#141418] px-3 py-2 text-sm" />
            <button type="button" onClick={() => void createPoll()} disabled={locked} className="rounded-lg bg-[#22C55E] text-white px-3 py-2 text-xs font-bold disabled:opacity-50">Create poll</button>
          </div>
          {polls.map((poll) => {
            const counts = (poll.options as string[]).map((_, index) =>
              Object.values(poll.votes || {}).filter((value) => value === index).length
            );
            return (
              <div key={poll.id} className="rounded-xl border border-slate-200 dark:border-[#27272A] p-3">
                <p className="text-sm font-bold text-slate-900 dark:text-white mb-2">{poll.question}</p>
                <div className="space-y-1.5">
                  {(poll.options as string[]).map((option, index) => (
                    <button key={option} type="button" onClick={() => void vote(poll, index)} disabled={locked} className={`w-full flex justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${poll.votes?.[userId] === index ? 'border-[#22C55E] bg-[#22C55E]/10' : 'border-slate-200 dark:border-[#27272A]'}`}>
                      <span>{option}</span><span className="font-mono">{counts[index]}</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'tasks' && (
        <div className="space-y-3">
          <div className="flex gap-2">
            <input value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} placeholder="New shared task" disabled={locked} className="flex-1 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#141418] px-3 py-2 text-sm" />
            <button type="button" onClick={() => void addTask()} disabled={locked} className="rounded-lg bg-[#22C55E] text-white px-3 py-2 text-xs font-bold disabled:opacity-50">Add</button>
          </div>
          <div className="space-y-2">
            {tasks.map((task) => (
              <button key={task.id} type="button" onClick={() => void toggleTask(task)} disabled={locked} className="w-full flex items-center gap-2 rounded-xl border border-slate-200 dark:border-[#27272A] px-3 py-2 text-left text-sm">
                <CheckSquare className={`w-4 h-4 ${task.completedBy?.[userId] ? 'text-[#22C55E]' : 'text-slate-400'}`} />
                <span className={task.completedBy?.[userId] ? 'line-through text-slate-400' : 'text-slate-800 dark:text-zinc-100'}>{task.title}</span>
              </button>
            ))}
            {tasks.length === 0 && <p className="text-xs text-slate-500 dark:text-zinc-500">No shared tasks yet.</p>}
          </div>
        </div>
      )}
    </section>
  );
};
