import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { CheckCircle2, ClipboardCheck, Clock3, Plus, Send, Trash2 } from 'lucide-react';
import { db } from '../lib/firebase';
import { buildApiUrl } from '../lib/apiClient';

interface DraftQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
  marks: number;
}

interface StudyRoomExamsProps {
  roomId: string;
  userId: string;
  canModerate: boolean;
  roomClosed: boolean;
}

export const StudyRoomExams: React.FC<StudyRoomExamsProps> = ({
  roomId,
  userId,
  canModerate,
  roomClosed,
}) => {
  const [exams, setExams] = useState<any[]>([]);
  const [title, setTitle] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [passMark, setPassMark] = useState(50);
  const [draftQuestions, setDraftQuestions] = useState<DraftQuestion[]>([]);
  const [draftPrompt, setDraftPrompt] = useState('');
  const [draftOptions, setDraftOptions] = useState(['', '', '', '']);
  const [draftCorrectIndex, setDraftCorrectIndex] = useState(0);
  const [draftMarks, setDraftMarks] = useState(1);
  const [aiSubject, setAiSubject] = useState('Mathematics');
  const [aiTopic, setAiTopic] = useState('');
  const [aiLevel, setAiLevel] = useState('Secondary');
  const [aiDifficulty, setAiDifficulty] = useState('Medium');
  const [aiCount, setAiCount] = useState(5);
  const [aiInstructions, setAiInstructions] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');
  const [activeExamId, setActiveExamId] = useState('');
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [deadlineMs, setDeadlineMs] = useState(0);
  const [attempt, setAttempt] = useState<any>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const submittingRef = useRef(false);

  useEffect(() => {
    return onSnapshot(
      query(collection(db, 'study_rooms', roomId, 'exams'), orderBy('createdAtMs', 'desc')),
      (snapshot) => setExams(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })))
    );
  }, [roomId]);

  useEffect(() => {
    if (!activeExamId) {
      setAttempt(null);
      return;
    }
    return onSnapshot(doc(db, 'study_rooms', roomId, 'exams', activeExamId, 'attempts', userId), (snapshot) => {
      setAttempt(snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null);
    });
  }, [activeExamId, roomId, userId]);

  useEffect(() => {
    if (!deadlineMs) return;
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [deadlineMs]);

  const activeExam = useMemo(
    () => exams.find((exam) => exam.id === activeExamId) || null,
    [activeExamId, exams]
  );

  const submitAttempt = async (force = false) => {
    if (!activeExam || !activeExamId || submittingRef.current) return;
    if (!force && deadlineMs && Date.now() > deadlineMs) force = true;
    if (!force && attempt?.status === 'submitted') return;
    submittingRef.current = true;
    try {
      let score = 0;
      let totalMarks = 0;
      (activeExam.questions || []).forEach((question: any, index: number) => {
        const marks = Number(question.marks) || 1;
        totalMarks += marks;
        if (answers[index] === Number(question.correctIndex)) score += marks;
      });
      const percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 100) : 0;
      await setDoc(doc(db, 'study_rooms', roomId, 'exams', activeExamId, 'attempts', userId), {
        uid: userId,
        answers,
        score,
        totalMarks,
        percentage,
        passed: percentage >= Number(activeExam.passMark || 50),
        status: 'submitted',
        startedAtMs: attempt?.startedAtMs || Date.now(),
        submittedAtMs: Date.now(),
        submittedAt: serverTimestamp(),
      });
      setDeadlineMs(0);
    } finally {
      submittingRef.current = false;
    }
  };

  useEffect(() => {
    if (deadlineMs && Date.now() >= deadlineMs && attempt?.status !== 'submitted') {
      void submitAttempt(true);
    }
  }, [deadlineMs, nowMs]); // eslint-disable-line react-hooks/exhaustive-deps

  const addDraftQuestion = () => {
    const options = draftOptions.map((option) => option.trim());
    if (!draftPrompt.trim() || options.some((option) => !option)) return;
    setDraftQuestions((current) => [
      ...current,
      {
        prompt: draftPrompt.trim(),
        options,
        correctIndex: draftCorrectIndex,
        marks: draftMarks,
      },
    ]);
    setDraftPrompt('');
    setDraftOptions(['', '', '', '']);
    setDraftCorrectIndex(0);
    setDraftMarks(1);
  };

  const generateWithAi = async () => {
    if (!aiTopic.trim()) {
      setAiError('Enter a topic or chapter.');
      return;
    }
    setAiBusy(true);
    setAiError('');
    try {
      const response = await fetch(buildApiUrl('/api/exam-questions'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: aiSubject,
          topic: aiTopic,
          level: aiLevel,
          difficulty: aiDifficulty,
          count: aiCount,
          instructions: aiInstructions,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        const message =
          typeof payload?.error === 'string'
            ? payload.error
            : payload?.error?.message || 'AI question generation failed.';
        throw new Error(message);
      }
      const generated = (payload?.questions || []).filter(
        (question: any) =>
          String(question?.prompt || '').trim() &&
          Array.isArray(question?.options) &&
          question.options.length === 4
      );
      if (!generated.length) throw new Error('AI did not return valid questions.');
      const questions = [...draftQuestions, ...generated];
      const examTitle =
        title.trim() || `${aiSubject.trim() || 'General'} — ${aiTopic.trim()}`.slice(0, 160);
      await setDoc(doc(collection(db, 'study_rooms', roomId, 'exams')), {
        ownerId: userId,
        title: examTitle,
        durationMinutes: Math.max(1, Math.min(360, Number(durationMinutes))),
        passMark: Math.max(0, Math.min(100, Number(passMark))),
        status: 'published',
        questions,
        createdBy: userId,
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
      });
      setTitle('');
      setDraftQuestions([]);
      setAiError('');
    } catch (error: any) {
      setAiError(
        error?.message ||
          'AI question generation failed. The model may be busy; please try again shortly.'
      );
    } finally {
      setAiBusy(false);
    }
  };

  const publishExam = async () => {
    if (!title.trim() || draftQuestions.length === 0) return;
    await setDoc(doc(collection(db, 'study_rooms', roomId, 'exams')), {
      ownerId: userId,
      title: title.trim().slice(0, 160),
      durationMinutes: Math.max(1, Math.min(360, Number(durationMinutes))),
      passMark: Math.max(0, Math.min(100, Number(passMark))),
      status: 'published',
      questions: draftQuestions,
      createdBy: userId,
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    });
    setTitle('');
    setDraftQuestions([]);
  };

  const startExam = async (exam: any) => {
    if (!exam?.id) return;
    const startedAtMs = Date.now();
    setAnswers({});
    setActiveExamId(exam.id);
    setDeadlineMs(startedAtMs + Number(exam.durationMinutes) * 60 * 1000);
    setNowMs(startedAtMs);
    await setDoc(doc(db, 'study_rooms', roomId, 'exams', exam.id, 'attempts', userId), {
      uid: userId,
      answers: {},
      status: 'in_progress',
      startedAtMs,
      deadlineMs: startedAtMs + Number(exam.durationMinutes) * 60 * 1000,
      createdAt: serverTimestamp(),
    });
  };

  const resumeActiveExam = (exam: any) => {
    setActiveExamId(exam.id);
    setDeadlineMs(Number(attempt?.deadlineMs) || Date.now() + Number(exam.durationMinutes) * 60 * 1000);
  };

  const remainingSeconds = deadlineMs ? Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000)) : 0;
  const remainingLabel = `${String(Math.floor(remainingSeconds / 60)).padStart(2, '0')}:${String(
    remainingSeconds % 60
  ).padStart(2, '0')}`;

  return (
    <section className="space-y-4">
      {activeExam && deadlineMs > 0 && attempt?.status !== 'submitted' ? (
        <div className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-4 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#16A34A]">Live examination</p>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">{activeExam.title}</h3>
            </div>
            <div className="inline-flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-[#141418] px-3 py-2 font-mono text-sm font-bold">
              <Clock3 className="w-4 h-4 text-[#22C55E]" />
              {remainingLabel}
            </div>
          </div>
          {(activeExam.questions || []).map((question: any, index: number) => (
            <div key={index} className="rounded-xl border border-slate-200 dark:border-[#27272A] p-3 space-y-2">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {index + 1}. {question.prompt}
              </p>
              <div className="grid gap-2">
                {(question.options || []).map((option: string, optionIndex: number) => (
                  <label
                    key={optionIndex}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm cursor-pointer ${
                      answers[index] === optionIndex
                        ? 'border-[#22C55E] bg-[#22C55E]/10'
                        : 'border-slate-200 dark:border-[#27272A]'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`question-${index}`}
                      checked={answers[index] === optionIndex}
                      onChange={() => setAnswers((current) => ({ ...current, [index]: optionIndex }))}
                    />
                    <span>{String.fromCharCode(65 + optionIndex)}. {option}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() => void submitAttempt()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#22C55E] px-4 py-2 text-sm font-bold text-white"
          >
            <Send className="w-4 h-4" /> Submit examination
          </button>
        </div>
      ) : attempt?.status === 'submitted' && activeExam ? (
        <div className="rounded-2xl border border-[#22C55E]/40 bg-[#22C55E]/5 p-5">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-[#22C55E]" />
            <h3 className="font-bold text-slate-900 dark:text-white">Examination submitted</h3>
          </div>
          <p className="mt-2 text-sm text-slate-600 dark:text-zinc-300">
            Score: {attempt.score}/{attempt.totalMarks} ({attempt.percentage}%)
          </p>
          <button
            type="button"
            onClick={() => {
              setActiveExamId('');
              setDeadlineMs(0);
              setAttempt(null);
            }}
            className="mt-3 text-xs font-bold text-[#16A34A]"
          >
            Back to examinations
          </button>
        </div>
      ) : (
        <>
          {canModerate && !roomClosed && (
            <div className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Create classroom examination</h3>
              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Examination title"
                  className="rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#141418] px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  value={durationMinutes}
                  onChange={(event) => setDurationMinutes(Number(event.target.value))}
                  min={1}
                  placeholder="Minutes"
                  className="rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#141418] px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  value={passMark}
                  onChange={(event) => setPassMark(Number(event.target.value))}
                  min={0}
                  max={100}
                  placeholder="Pass mark %"
                  className="rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#141418] px-3 py-2 text-sm"
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-[#27272A] p-3 space-y-2">
                <p className="text-xs font-bold text-slate-800 dark:text-zinc-100">Generate questions with AI</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    value={aiSubject}
                    onChange={(event) => setAiSubject(event.target.value)}
                    placeholder="Subject"
                    className="rounded-lg border border-slate-200 dark:border-[#27272A] px-3 py-2 text-sm"
                  />
                  <input
                    value={aiTopic}
                    onChange={(event) => setAiTopic(event.target.value)}
                    placeholder="Topic or chapter"
                    className="rounded-lg border border-slate-200 dark:border-[#27272A] px-3 py-2 text-sm"
                  />
                  <input
                    value={aiLevel}
                    onChange={(event) => setAiLevel(event.target.value)}
                    placeholder="Class or academic level"
                    className="rounded-lg border border-slate-200 dark:border-[#27272A] px-3 py-2 text-sm"
                  />
                  <select
                    value={aiDifficulty}
                    onChange={(event) => setAiDifficulty(event.target.value)}
                    className="rounded-lg border border-slate-200 dark:border-[#27272A] px-3 py-2 text-sm"
                  >
                    <option>Easy</option>
                    <option>Medium</option>
                    <option>Hard</option>
                    <option>Mixed</option>
                  </select>
                  <input
                    type="number"
                    value={aiCount}
                    onChange={(event) => setAiCount(Number(event.target.value))}
                    min={1}
                    max={20}
                    placeholder="Number of questions"
                    className="rounded-lg border border-slate-200 dark:border-[#27272A] px-3 py-2 text-sm"
                  />
                  <input
                    value={aiInstructions}
                    onChange={(event) => setAiInstructions(event.target.value)}
                    placeholder="Additional instructions"
                    className="rounded-lg border border-slate-200 dark:border-[#27272A] px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void generateWithAi()}
                  disabled={aiBusy}
                  className="rounded-lg bg-[#22C55E] px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {aiBusy ? 'Generating...' : 'Generate with AI'}
                </button>
                {aiError && <p className="text-xs font-semibold text-rose-500">{aiError}</p>}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-[#27272A] p-3 space-y-2">
                <textarea
                  value={draftPrompt}
                  onChange={(event) => setDraftPrompt(event.target.value)}
                  placeholder="Question"
                  className="w-full min-h-20 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#141418] px-3 py-2 text-sm"
                />
                <div className="grid gap-2 sm:grid-cols-2">
                  {draftOptions.map((option, index) => (
                    <input
                      key={index}
                      value={option}
                      onChange={(event) =>
                        setDraftOptions((current) =>
                          current.map((value, optionIndex) => (optionIndex === index ? event.target.value : value))
                        )
                      }
                      placeholder={`Option ${String.fromCharCode(65 + index)}`}
                      className="rounded-lg border border-slate-200 dark:border-[#27272A] px-3 py-2 text-sm"
                    />
                  ))}
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <select
                    value={draftCorrectIndex}
                    onChange={(event) => setDraftCorrectIndex(Number(event.target.value))}
                    className="rounded-lg border border-slate-200 dark:border-[#27272A] px-3 py-2 text-sm"
                  >
                    {[0, 1, 2, 3].map((index) => (
                      <option key={index} value={index}>Correct: {String.fromCharCode(65 + index)}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    value={draftMarks}
                    onChange={(event) => setDraftMarks(Number(event.target.value))}
                    min={1}
                    placeholder="Marks"
                    className="rounded-lg border border-slate-200 dark:border-[#27272A] px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={addDraftQuestion}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-100 dark:bg-[#141418] px-3 py-2 text-xs font-bold"
                  >
                    <Plus className="w-4 h-4" /> Add question
                  </button>
                </div>
              </div>

              {draftQuestions.length > 0 && (
                <div className="space-y-2">
                  {draftQuestions.map((question, index) => (
                    <div key={index} className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-[#27272A] px-3 py-2">
                      <p className="min-w-0 flex-1 truncate text-xs">{index + 1}. {question.prompt}</p>
                      <button
                        type="button"
                        onClick={() => setDraftQuestions((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                        className="text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => void publishExam()}
                disabled={!title.trim() || draftQuestions.length === 0}
                className="inline-flex items-center gap-2 rounded-lg bg-[#22C55E] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
              >
                <ClipboardCheck className="w-4 h-4" /> Publish examination
              </button>
            </div>
          )}

          <div className="grid gap-3">
            {exams.filter((exam) => exam.status === 'published').map((exam) => (
              <div key={exam.id} className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-slate-900 dark:text-white">{exam.title}</h3>
                    <p className="text-xs text-slate-500 dark:text-zinc-500">
                      {exam.questions?.length || 0} questions · {exam.durationMinutes} minutes · Pass {exam.passMark}%
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void startExam(exam)}
                    disabled={roomClosed}
                    className="rounded-lg bg-[#22C55E] px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    Start
                  </button>
                </div>
              </div>
            ))}
            {exams.filter((exam) => exam.status === 'published').length === 0 && (
              <p className="text-xs text-slate-500 dark:text-zinc-500">No examinations published yet.</p>
            )}
          </div>
        </>
      )}
    </section>
  );
};
