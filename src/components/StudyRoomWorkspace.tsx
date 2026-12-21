import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { CheckSquare, ClipboardList, Link2, Monitor, NotebookPen, Plus, Trash2, Video } from 'lucide-react';
import { db } from '../lib/firebase';
import { StudyRoomExams } from './StudyRoomExams';

type WorkspaceTab = 'notes' | 'resources' | 'questions' | 'exams' | 'polls' | 'tasks';

const PDF_CHUNK_CHARS = 420_000;
const MAX_QUESTION_PDF_BYTES = 5 * 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Could not read PDF.'));
    reader.readAsDataURL(file);
  });
}

function base64ToPdfBlob(base64: string): Blob {
  const bytes = atob(base64);
  const output = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) output[i] = bytes.charCodeAt(i);
  return new Blob([output], { type: 'application/pdf' });
}

interface StudyRoomWorkspaceProps {
  roomId: string;
  userId: string;
  canModerate: boolean;
  roomClosed: boolean;
  onHostVideo: () => void;
  onHostScreenShare: () => void;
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
  onHostVideo,
  onHostScreenShare,
}) => {
  const [tab, setTab] = useState<WorkspaceTab>('notes');
  const [note, setNote] = useState('');
  const [resources, setResources] = useState<any[]>([]);
  const [polls, setPolls] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [pdfUrls, setPdfUrls] = useState<Record<string, string>>({});
  const [questionText, setQuestionText] = useState('');
  const [questionAnswer, setQuestionAnswer] = useState('');
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [submissions, setSubmissions] = useState<Record<string, any[]>>({});
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [questionError, setQuestionError] = useState('');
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
    const unsubQuestions = onSnapshot(
      query(collection(db, 'study_rooms', roomId, 'workspaceQuestions'), orderBy('createdAtMs', 'desc')),
      (snap) => setQuestions(snap.docs.map((item) => ({ id: item.id, ...item.data() })))
    );
    return () => {
      unsubNote();
      unsubResources();
      unsubPolls();
      unsubTasks();
      unsubQuestions();
    };
  }, [roomId]);

  useEffect(() => {
    let cancelled = false;
    const createdUrls: string[] = [];
    const loadPdfs = async () => {
      const next: Record<string, string> = {};
      for (const question of questions.filter((item) => item.kind === 'pdf' && item.chunkCount > 0)) {
        try {
          const snapshot = await getDocs(
            query(
              collection(db, 'study_rooms', roomId, 'workspaceQuestions', question.id, 'media_chunks'),
              orderBy('index')
            )
          );
          const chunks = snapshot.docs
            .map((item) => item.data())
            .sort((a, b) => Number(a.index) - Number(b.index))
            .map((item) => String(item.data || ''));
          if (chunks.length === 0) continue;
          const url = URL.createObjectURL(base64ToPdfBlob(chunks.join('')));
          createdUrls.push(url);
          next[question.id] = url;
        } catch {
          // Keep the question visible even if its PDF chunks cannot be loaded.
        }
      }
      if (!cancelled) setPdfUrls(next);
    };
    void loadPdfs();
    return () => {
      cancelled = true;
      for (const url of createdUrls) URL.revokeObjectURL(url);
    };
  }, [questions, roomId]);

  useEffect(() => {
    const questionIds = questions.map((question) => question.id).filter(Boolean);
    const unsubscribers = questionIds.map((questionId) => {
      const submissionsQuery = canModerate
        ? query(collection(db, 'study_rooms', roomId, 'workspaceQuestions', questionId, 'submissions'))
        : query(
            collection(db, 'study_rooms', roomId, 'workspaceQuestions', questionId, 'submissions'),
            where('uid', '==', userId)
          );
      return onSnapshot(submissionsQuery, (snapshot) => {
        setSubmissions((current) => ({
          ...current,
          [questionId]: snapshot.docs.map((item) => ({ id: item.id, ...item.data() })),
        }));
      });
    });
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [canModerate, roomId, questions.map((question) => question.id).join('|'), userId]);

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

  const publishQuestionText = async () => {
    if (!questionText.trim()) return;
    await setDoc(doc(collection(db, 'study_rooms', roomId, 'workspaceQuestions')), {
      kind: 'text',
      title: questionText.trim().slice(0, 80),
      text: questionText.trim().slice(0, 10000),
      answer: questionAnswer.trim().slice(0, 2000),
      revealed: false,
      presented: false,
      createdBy: userId,
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    });
    setQuestionText('');
    setQuestionAnswer('');
  };

  const uploadQuestionPdf = async (file?: File) => {
    if (!file) return;
    setQuestionError('');
    if (file.type !== 'application/pdf' || file.size > MAX_QUESTION_PDF_BYTES) {
      setQuestionError('Choose a PDF smaller than 5 MB.');
      return;
    }
    setUploadingPdf(true);
    try {
      const questionId = doc(collection(db, 'study_rooms', roomId, 'workspaceQuestions')).id;
      const base64 = await readFileAsBase64(file);
      const chunks: string[] = [];
      for (let i = 0; i < base64.length; i += PDF_CHUNK_CHARS) chunks.push(base64.slice(i, i + PDF_CHUNK_CHARS));
      if (chunks.length > 35) {
        throw new Error('PDF is too large for room uploads. Choose a PDF under 5 MB.');
      }
      for (let index = 0; index < chunks.length; index += 1) {
        await setDoc(doc(db, 'study_rooms', roomId, 'workspaceQuestions', questionId, 'media_chunks', `chunk_${index}`), {
          index,
          data: chunks[index],
          createdAt: serverTimestamp(),
        });
      }
      await setDoc(doc(db, 'study_rooms', roomId, 'workspaceQuestions', questionId), {
        kind: 'pdf',
        title: file.name.slice(0, 160),
        fileName: file.name.slice(0, 160),
        chunkCount: chunks.length,
        answer: questionAnswer.trim().slice(0, 2000),
        revealed: false,
        presented: false,
        createdBy: userId,
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
      });
      setQuestionAnswer('');
    } catch (error: any) {
      setQuestionError(error?.message || 'Could not upload this PDF.');
    } finally {
      setUploadingPdf(false);
    }
  };

  const presentQuestion = async (questionId: string) => {
    const batch = writeBatch(db);
    questions.forEach((question) => {
      batch.update(doc(db, 'study_rooms', roomId, 'workspaceQuestions', question.id), {
        presented: question.id === questionId,
      });
    });
    await batch.commit();
  };

  const revealQuestion = async (question: any) => {
    await updateDoc(doc(db, 'study_rooms', roomId, 'workspaceQuestions', question.id), {
      revealed: !Boolean(question.revealed),
    });
  };

  const submitAnswer = async (questionId: string) => {
    const answer = (answerDrafts[questionId] || '').trim();
    if (!answer) return;
    await setDoc(doc(db, 'study_rooms', roomId, 'workspaceQuestions', questionId, 'submissions', userId), {
      uid: userId,
      answer: answer.slice(0, 5000),
      createdAt: serverTimestamp(),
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
        <button type="button" onClick={() => setTab('questions')} className={tabClass(tab === 'questions')}><ClipboardList className="w-3.5 h-3.5" />Questions</button>
        <button type="button" onClick={() => setTab('exams')} className={tabClass(tab === 'exams')}><ClipboardList className="w-3.5 h-3.5" />Exams</button>
        <button type="button" onClick={() => setTab('polls')} className={tabClass(tab === 'polls')}><ClipboardList className="w-3.5 h-3.5" />Polls</button>
        <button type="button" onClick={() => setTab('tasks')} className={tabClass(tab === 'tasks')}><CheckSquare className="w-3.5 h-3.5" />Tasks</button>
      </div>

      {tab === 'exams' && (
        <StudyRoomExams
          roomId={roomId}
          userId={userId}
          canModerate={canModerate}
          roomClosed={roomClosed}
        />
      )}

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

      {tab === 'questions' && (
        <div className="space-y-3">
          {canModerate && (
            <div className="rounded-xl border border-[#22C55E]/30 bg-[#22C55E]/5 p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-800 dark:text-zinc-100">Host question delivery</p>
                <div className="flex gap-2">
                  <button type="button" onClick={onHostVideo} disabled={locked} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-50"><Video className="w-3.5 h-3.5 text-[#22C55E]" />Video yourself</button>
                  <button type="button" onClick={onHostScreenShare} disabled={locked} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-50"><Monitor className="w-3.5 h-3.5 text-[#22C55E]" />Share screen</button>
                </div>
              </div>
              <textarea
                value={questionText}
                onChange={(event) => setQuestionText(event.target.value)}
                disabled={locked}
                placeholder="Paste or type a question for everyone..."
                className="w-full min-h-28 resize-y rounded-lg border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#141418] px-3 py-2 text-sm outline-none focus:border-[#22C55E]"
              />
              <input
                value={questionAnswer}
                onChange={(event) => setQuestionAnswer(event.target.value)}
                disabled={locked}
                placeholder="Optional answer or solution (revealed by host)"
                className="w-full rounded-lg border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#141418] px-3 py-2 text-sm outline-none focus:border-[#22C55E]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => void publishQuestionText()} disabled={locked || !questionText.trim()} className="rounded-lg bg-[#22C55E] text-white px-3 py-2 text-xs font-bold disabled:opacity-50">Publish text</button>
                <label className="cursor-pointer rounded-lg border border-slate-200 dark:border-[#27272A] px-3 py-2 text-xs font-bold">
                  {uploadingPdf ? 'Uploading...' : 'Upload question PDF'}
                  <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={(event) => void uploadQuestionPdf(event.target.files?.[0])} disabled={locked || uploadingPdf} />
                </label>
              </div>
              {questionError && <p className="text-xs font-semibold text-rose-500">{questionError}</p>}
            </div>
          )}
          <div className="space-y-2">
            {questions.map((question) => (
              <article
                key={question.id}
                className={`rounded-xl border p-3 space-y-3 ${
                  question.presented
                    ? 'border-[#22C55E] bg-[#22C55E]/5'
                    : 'border-slate-200 dark:border-[#27272A]'
                }`}
              >
                {question.presented && (
                  <span className="inline-flex rounded-full bg-[#22C55E] px-2 py-0.5 text-[10px] font-bold text-white">
                    Presenting
                  </span>
                )}
                {question.kind === 'pdf' ? (
                  <a
                    href={pdfUrls[question.id]}
                    target="_blank"
                    rel="noreferrer"
                    className="block text-sm font-bold text-[#16A34A] hover:underline"
                  >
                    {question.fileName || question.title}
                  </a>
                ) : (
                  <p className="whitespace-pre-wrap text-sm text-slate-800 dark:text-zinc-100">{question.text}</p>
                )}

                {canModerate && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void presentQuestion(question.id)}
                      disabled={locked}
                      className="rounded-lg border border-slate-200 dark:border-[#27272A] px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-50"
                    >
                      {question.presented ? 'Presenting' : 'Present'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void revealQuestion(question)}
                      disabled={locked || !question.answer}
                      className="rounded-lg border border-slate-200 dark:border-[#27272A] px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-50"
                    >
                      {question.revealed ? 'Hide answer' : 'Reveal answer'}
                    </button>
                    <span className="self-center text-[11px] text-slate-500 dark:text-zinc-500">
                      {submissions[question.id]?.length || 0} answers
                    </span>
                  </div>
                )}

                {question.revealed && question.answer && (
                  <div className="rounded-lg border border-[#22C55E]/30 bg-[#22C55E]/10 px-3 py-2">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-[#16A34A]">Answer revealed</p>
                    <p className="whitespace-pre-wrap text-sm text-slate-800 dark:text-zinc-100">{question.answer}</p>
                  </div>
                )}

                {question.presented && !canModerate && !locked && (
                  <div className="grid gap-2">
                    <textarea
                      value={answerDrafts[question.id] || ''}
                      onChange={(event) =>
                        setAnswerDrafts((current) => ({ ...current, [question.id]: event.target.value }))
                      }
                      placeholder="Type your answer..."
                      className="min-h-20 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#141418] px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => void submitAnswer(question.id)}
                      disabled={!(answerDrafts[question.id] || '').trim()}
                      className="justify-self-start rounded-lg bg-[#22C55E] px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                    >
                      Submit answer
                    </button>
                  </div>
                )}

                {canModerate && (submissions[question.id]?.length || 0) > 0 && (
                  <div className="space-y-1 border-t border-slate-200 pt-2 dark:border-[#27272A]">
                    {submissions[question.id].map((submission) => (
                      <p key={submission.id} className="text-xs text-slate-600 dark:text-zinc-300">
                        <span className="font-mono">{submission.uid.slice(0, 8)}</span>: {submission.answer}
                      </p>
                    ))}
                  </div>
                )}
              </article>
            ))}
            {questions.length === 0 && <p className="text-xs text-slate-500 dark:text-zinc-500">No questions published yet.</p>}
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
