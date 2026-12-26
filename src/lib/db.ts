import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { FIELD_LIMITS } from './constants';
import { TRIAL_DURATION_MS } from '../../shared/plans';
import type {
  ExamQuestionResult,
  ExamResultDoc,
  ExplanationResult,
  ExplanationStyleId,
  FeedbackDoc,
  FlashcardDeckDoc,
  FlashcardItem,
  HistoryItemDoc,
  HistoryToolKey,
  InterviewSessionDoc,
  PdfNoteAnnotationDoc,
  SavedExplanationDoc,
  ShareDoc,
  StudyNoteDoc,
  StudyPlanDay,
  StudyPlanDoc,
  UserPreferencesDoc,
  UserProfile,
  WorkspaceDoc,
  WorkspaceNoteDoc,
} from '../types';

function makeSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.slice(0, 64);
}

function sanitizeResult(result: ExplanationResult): ExplanationResult {
  return {
    title: result.title.slice(0, FIELD_LIMITS.TITLE_MAX),
    detectedSourceLanguage: (result.detectedSourceLanguage || 'Unknown').slice(0, FIELD_LIMITS.LANGUAGE_MAX),
    summary: result.summary.slice(0, FIELD_LIMITS.SUMMARY_MAX),
    explanation: result.explanation.slice(0, FIELD_LIMITS.EXPLANATION_MAX),
    extractedText: (result.extractedText || '').slice(0, FIELD_LIMITS.EXTRACTED_TEXT_MAX),
    importantPoints: (result.importantPoints || []).slice(0, FIELD_LIMITS.LIST_ITEMS_MAX).map((s) => String(s).slice(0, 600)),
    keyFacts: (result.keyFacts || [])
      .slice(0, 12)
      .map((f) => ({
        label: String(f.label || '').slice(0, 100),
        value: String(f.value || '').slice(0, 300),
      }))
      .filter((f) => f.label && f.value),
    terminology: (result.terminology || []).slice(0, FIELD_LIMITS.LIST_ITEMS_MAX).map((t) => ({
      term: String(t.term || '').slice(0, 140),
      meaning: String(t.meaning || '').slice(0, 600),
      example: String(t.example || '').slice(0, 400),
    })),
    stepByStep: (result.stepByStep || []).slice(0, FIELD_LIMITS.LIST_ITEMS_MAX).map((st, idx) => ({
      step: Number.isFinite(st.step) ? st.step : idx + 1,
      title: String(st.title || '').slice(0, 160),
      detail: String(st.detail || '').slice(0, 700),
      sourceRef: String(st.sourceRef || '').slice(0, 140),
    })),
    qa: (result.qa || []).slice(0, FIELD_LIMITS.LIST_ITEMS_MAX).map((q) => ({
      question: String(q.question || '').slice(0, 400),
      answer: String(q.answer || '').slice(0, 1000),
    })),
    examples: (result.examples || []).slice(0, 10).map((e) => String(e).slice(0, 500)),
    sourceReferences: (result.sourceReferences || []).slice(0, FIELD_LIMITS.LIST_ITEMS_MAX).map((r) => ({
      section: String(r.section || '').slice(0, 160),
      note: String(r.note || '').slice(0, 500),
    })),
    followUpSuggestions: (result.followUpSuggestions || []).slice(0, 8).map((s) => String(s).slice(0, 240)),
    uncertaintyNotes: (result.uncertaintyNotes || '').slice(0, FIELD_LIMITS.UNCERTAINTY_MAX),
    professionalAdviceNotice: (result.professionalAdviceNotice || '').slice(0, FIELD_LIMITS.ADVICE_MAX),
  };
}

export async function getOrCreateUserProfile(
  uid: string,
  email: string,
  displayName: string,
): Promise<UserProfile> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const newProfile = {
      uid,
      email: email.slice(0, FIELD_LIMITS.EMAIL_MAX),
      displayName: (displayName || email.split('@')[0] || 'Reader').slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX),
      preferredLanguage: 'English',
      preferredStyle: 'super_simple' as ExplanationStyleId,
      themePreference: 'light' as const,
      saveConsentDefault: false,
      plan: 'trial' as const,
      subscriptionStatus: 'trialing' as const,
      billingInterval: 'none' as const,
      trialStartDate: serverTimestamp(),
      trialEndDate: Timestamp.fromMillis(Date.now() + TRIAL_DURATION_MS),
      totalExplanations: 0,
      monthlyExplanations: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, newProfile);
    const created = await getDoc(ref);
    return (created.data() ?? newProfile) as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: Pick<
    UserProfile,
    'displayName' | 'preferredLanguage' | 'preferredStyle' | 'themePreference' | 'saveConsentDefault'
  >,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: updates.displayName.trim().slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX) || 'Reader',
      preferredLanguage: updates.preferredLanguage.slice(0, FIELD_LIMITS.LANGUAGE_MAX),
      preferredStyle: updates.preferredStyle,
      themePreference: updates.themePreference,
      saveConsentDefault: Boolean(updates.saveConsentDefault),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function incrementUsageCounters(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      totalExplanations: increment(1),
      monthlyExplanations: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveExplanationRecord(params: {
  ownerId: string;
  kind: 'document' | 'image' | 'text';
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  targetLanguage: string;
  style: ExplanationStyleId;
  result: ExplanationResult;
  consentGiven: boolean;
}): Promise<SavedExplanationDoc> {
  if (!params.consentGiven) {
    throw new Error('Explicit user consent is required before saving an explanation.');
  }
  const id = makeSafeId('exp');
  const path = `users/${params.ownerId}/explanations/${id}`;
  const cleanResult = sanitizeResult(params.result);

  const payload = {
    id,
    ownerId: params.ownerId,
    title: cleanResult.title || params.fileName.slice(0, FIELD_LIMITS.TITLE_MAX),
    kind: params.kind,
    fileName: params.fileName.slice(0, FIELD_LIMITS.FILE_NAME_MAX),
    mimeType: params.mimeType.slice(0, FIELD_LIMITS.MIME_TYPE_MAX),
    fileSizeBytes: Math.max(0, Math.min(params.fileSizeBytes, 13000000)),
    targetLanguage: params.targetLanguage.slice(0, FIELD_LIMITS.LANGUAGE_MAX),
    style: params.style,
    summary: cleanResult.summary.slice(0, FIELD_LIMITS.SUMMARY_MAX),
    isFavorite: false,
    consentGiven: true,
    result: cleanResult,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', params.ownerId, 'explanations', id), payload);
    return payload as SavedExplanationDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listUserExplanations(ownerId: string): Promise<SavedExplanationDoc[]> {
  const path = `users/${ownerId}/explanations`;
  try {
    const q = query(
      collection(db, 'users', ownerId, 'explanations'),
      where('ownerId', '==', ownerId),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SavedExplanationDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleExplanationFavorite(
  ownerId: string,
  explanationId: string,
  nextValue: boolean,
): Promise<void> {
  const path = `users/${ownerId}/explanations/${explanationId}`;
  try {
    await updateDoc(doc(db, 'users', ownerId, 'explanations', explanationId), {
      isFavorite: nextValue,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteExplanationRecord(ownerId: string, explanationId: string): Promise<void> {
  const path = `users/${ownerId}/explanations/${explanationId}`;
  try {
    await deleteDoc(doc(db, 'users', ownerId, 'explanations', explanationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteAllUserExplanations(ownerId: string): Promise<number> {
  const items = await listUserExplanations(ownerId);
  if (items.length === 0) return 0;
  const path = `users/${ownerId}/explanations`;
  try {
    const batch = writeBatch(db);
    items.forEach((item) => {
      batch.delete(doc(db, 'users', ownerId, 'explanations', item.id));
    });
    await batch.commit();
    return items.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createShareSnapshot(params: {
  ownerId: string;
  kind: 'document' | 'image' | 'text';
  fileName: string;
  targetLanguage: string;
  style: ExplanationStyleId;
  result: ExplanationResult;
}): Promise<string> {
  const id = makeSafeId('shr');
  const path = `shares/${id}`;
  const cleanResult = sanitizeResult(params.result);
  try {
    await setDoc(doc(db, 'shares', id), {
      id,
      ownerId: params.ownerId,
      title: cleanResult.title || params.fileName.slice(0, FIELD_LIMITS.TITLE_MAX),
      kind: params.kind,
      fileName: params.fileName.slice(0, FIELD_LIMITS.FILE_NAME_MAX),
      targetLanguage: params.targetLanguage.slice(0, FIELD_LIMITS.LANGUAGE_MAX),
      style: params.style,
      result: cleanResult,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function getShareSnapshot(shareId: string): Promise<ShareDoc | null> {
  const path = `shares/${shareId}`;
  try {
    const snap = await getDoc(doc(db, 'shares', shareId));
    return snap.exists() ? (snap.data() as ShareDoc) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function submitFeedback(params: {
  ownerId: string;
  userEmail: string;
  category: FeedbackDoc['category'];
  subject: string;
  message: string;
}): Promise<FeedbackDoc> {
  const id = makeSafeId('fb');
  const path = `feedback/${id}`;
  const docData = {
    id,
    ownerId: params.ownerId,
    userEmail: params.userEmail.slice(0, FIELD_LIMITS.EMAIL_MAX),
    category: params.category,
    subject: params.subject.trim().slice(0, FIELD_LIMITS.SUBJECT_MAX),
    message: params.message.trim().slice(0, FIELD_LIMITS.MESSAGE_MAX),
    status: 'open' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'feedback', id), docData);
    return docData as FeedbackDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listFeedbackForAdmin(): Promise<FeedbackDoc[]> {
  const path = 'feedback';
  try {
    const q = query(collection(db, 'feedback'), orderBy('createdAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FeedbackDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateFeedbackStatus(
  feedbackId: string,
  status: FeedbackDoc['status'],
): Promise<void> {
  const path = `feedback/${feedbackId}`;
  try {
    await updateDoc(doc(db, 'feedback', feedbackId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listUsersForAdmin(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function checkIsAdminRecord(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function saveHistoryItem(params: {
  ownerId: string;
  tool: HistoryToolKey;
  toolLabel: string;
  title: string;
  summary: string;
  language: string;
  data: unknown;
}): Promise<HistoryItemDoc> {
  const id = makeSafeId('hist');
  const path = `users/${params.ownerId}/history/${id}`;
  const serialized = JSON.stringify(params.data ?? {});
  const dataJson = serialized.length > 175000 ? serialized.slice(0, 175000) : serialized;

  const payload = {
    id,
    ownerId: params.ownerId,
    tool: params.tool,
    toolLabel: params.toolLabel.trim().slice(0, 80) || params.tool,
    title: params.title.trim().slice(0, 240) || `${params.toolLabel} Result`,
    summary: params.summary.trim().slice(0, 1000),
    language: params.language.trim().slice(0, 60) || 'English',
    dataJson,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', params.ownerId, 'history', id), payload);
    return payload as HistoryItemDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listUserHistory(ownerId: string): Promise<HistoryItemDoc[]> {
  const path = `users/${ownerId}/history`;
  try {
    const q = query(
      collection(db, 'users', ownerId, 'history'),
      where('ownerId', '==', ownerId),
      orderBy('createdAt', 'desc'),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as HistoryItemDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteHistoryItem(ownerId: string, historyId: string): Promise<void> {
  const path = `users/${ownerId}/history/${historyId}`;
  try {
    await deleteDoc(doc(db, 'users', ownerId, 'history', historyId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearUserHistory(ownerId: string): Promise<number> {
  const items = await listUserHistory(ownerId);
  if (items.length === 0) return 0;
  const path = `users/${ownerId}/history`;
  try {
    const batch = writeBatch(db);
    items.forEach((item) => {
      batch.delete(doc(db, 'users', ownerId, 'history', item.id));
    });
    await batch.commit();
    return items.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Flashcard Decks Subcollection ----------

function sanitizeFlashcards(cards: FlashcardItem[]): FlashcardItem[] {
  return cards.slice(0, 40).map((c, idx) => ({
    id: String(c.id || `card_${idx + 1}`).slice(0, 64),
    question: String(c.question || '').trim().slice(0, 600),
    answer: String(c.answer || '').trim().slice(0, 1200),
    hint: String(c.hint || '').trim().slice(0, 400),
    learned: Boolean(c.learned),
  }));
}

export async function saveFlashcardDeck(params: {
  ownerId: string;
  title: string;
  language: string;
  cards: FlashcardItem[];
}): Promise<FlashcardDeckDoc> {
  const id = makeSafeId('deck');
  const path = `users/${params.ownerId}/flashcardDecks/${id}`;
  const cleanCards = sanitizeFlashcards(params.cards);
  const learnedCount = cleanCards.filter((c) => c.learned).length;
  const payload = {
    id,
    ownerId: params.ownerId,
    title: params.title.trim().slice(0, 200) || 'Flashcard Deck',
    language: params.language.trim().slice(0, 60) || 'English',
    cardCount: cleanCards.length,
    learnedCount,
    cards: cleanCards,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', params.ownerId, 'flashcardDecks', id), payload);
    return payload as FlashcardDeckDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listFlashcardDecks(ownerId: string): Promise<FlashcardDeckDoc[]> {
  const path = `users/${ownerId}/flashcardDecks`;
  try {
    const q = query(
      collection(db, 'users', ownerId, 'flashcardDecks'),
      where('ownerId', '==', ownerId),
      orderBy('createdAt', 'desc'),
      limit(40),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FlashcardDeckDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateFlashcardDeckProgress(
  ownerId: string,
  deckId: string,
  cards: FlashcardItem[],
): Promise<void> {
  const path = `users/${ownerId}/flashcardDecks/${deckId}`;
  const cleanCards = sanitizeFlashcards(cards);
  const learnedCount = cleanCards.filter((c) => c.learned).length;
  try {
    await updateDoc(doc(db, 'users', ownerId, 'flashcardDecks', deckId), {
      cards: cleanCards,
      cardCount: cleanCards.length,
      learnedCount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFlashcardDeck(ownerId: string, deckId: string): Promise<void> {
  const path = `users/${ownerId}/flashcardDecks/${deckId}`;
  try {
    await deleteDoc(doc(db, 'users', ownerId, 'flashcardDecks', deckId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Exam Results Subcollection ----------

export async function saveExamResult(params: {
  ownerId: string;
  title: string;
  difficulty: 'easy' | 'medium' | 'hard';
  language: string;
  questions: ExamQuestionResult[];
}): Promise<ExamResultDoc> {
  const id = makeSafeId('exam');
  const path = `users/${params.ownerId}/examResults/${id}`;
  const cleanQuestions = params.questions.slice(0, 30).map((q, idx) => ({
    id: Number.isFinite(q.id) ? q.id : idx + 1,
    type: q.type,
    question: String(q.question || '').slice(0, 600),
    options: (q.options || []).slice(0, 6).map((o) => String(o).slice(0, 300)),
    correctAnswer: String(q.correctAnswer || '').slice(0, 500),
    userAnswer: String(q.userAnswer || '').slice(0, 1000),
    isCorrect: Boolean(q.isCorrect),
    explanation: String(q.explanation || '').slice(0, 1000),
  }));
  const totalQuestions = cleanQuestions.length;
  const correctCount = cleanQuestions.filter((q) => q.isCorrect).length;
  const scorePercent = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  const payload = {
    id,
    ownerId: params.ownerId,
    title: params.title.trim().slice(0, 200) || 'Practice Exam',
    difficulty: params.difficulty,
    language: params.language.trim().slice(0, 60) || 'English',
    totalQuestions,
    correctCount,
    scorePercent,
    questions: cleanQuestions,
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', params.ownerId, 'examResults', id), payload);
    return payload as ExamResultDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listExamResults(ownerId: string): Promise<ExamResultDoc[]> {
  const path = `users/${ownerId}/examResults`;
  try {
    const q = query(
      collection(db, 'users', ownerId, 'examResults'),
      where('ownerId', '==', ownerId),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ExamResultDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteExamResult(ownerId: string, resultId: string): Promise<void> {
  const path = `users/${ownerId}/examResults/${resultId}`;
  try {
    await deleteDoc(doc(db, 'users', ownerId, 'examResults', resultId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- PDF Highlights & Notes Subcollection ----------

export async function savePdfNote(params: {
  ownerId: string;
  documentName: string;
  pageNumber: number;
  selectedText: string;
  noteText: string;
  color: 'yellow' | 'purple' | 'blue' | 'green';
}): Promise<PdfNoteAnnotationDoc> {
  const id = makeSafeId('note');
  const path = `users/${params.ownerId}/pdfNotes/${id}`;
  const payload = {
    id,
    ownerId: params.ownerId,
    documentName: params.documentName.trim().slice(0, 240) || 'Untitled Document.pdf',
    pageNumber: Math.max(1, Math.min(Math.floor(params.pageNumber || 1), 5000)),
    selectedText: params.selectedText.trim().slice(0, 2000),
    noteText: params.noteText.trim().slice(0, 4000),
    color: params.color,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', params.ownerId, 'pdfNotes', id), payload);
    return payload as PdfNoteAnnotationDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listPdfNotes(ownerId: string): Promise<PdfNoteAnnotationDoc[]> {
  const path = `users/${ownerId}/pdfNotes`;
  try {
    const q = query(
      collection(db, 'users', ownerId, 'pdfNotes'),
      where('ownerId', '==', ownerId),
      orderBy('createdAt', 'desc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PdfNoteAnnotationDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updatePdfNote(
  ownerId: string,
  noteId: string,
  updates: { noteText: string; color: 'yellow' | 'purple' | 'blue' | 'green' },
): Promise<void> {
  const path = `users/${ownerId}/pdfNotes/${noteId}`;
  try {
    await updateDoc(doc(db, 'users', ownerId, 'pdfNotes', noteId), {
      noteText: updates.noteText.trim().slice(0, 4000),
      color: updates.color,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePdfNote(ownerId: string, noteId: string): Promise<void> {
  const path = `users/${ownerId}/pdfNotes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'users', ownerId, 'pdfNotes', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Study Plans Subcollection ----------

export async function saveStudyPlan(params: {
  ownerId: string;
  title: string;
  examDate: string;
  language: string;
  hoursPerDay: number;
  days: StudyPlanDay[];
}): Promise<StudyPlanDoc> {
  const id = makeSafeId('plan');
  const path = `users/${params.ownerId}/studyPlans/${id}`;
  const payload = {
    id,
    ownerId: params.ownerId,
    title: params.title.trim().slice(0, 200) || 'My Study Plan',
    examDate: params.examDate.trim().slice(0, 40) || new Date().toISOString().slice(0, 10),
    language: params.language.trim().slice(0, 60) || 'English',
    hoursPerDay: Math.max(0.5, Math.min(16, Number(params.hoursPerDay) || 2)),
    days: params.days.slice(0, 30),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', params.ownerId, 'studyPlans', id), payload);
    return payload as StudyPlanDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listStudyPlans(ownerId: string): Promise<StudyPlanDoc[]> {
  const path = `users/${ownerId}/studyPlans`;
  try {
    const q = query(
      collection(db, 'users', ownerId, 'studyPlans'),
      where('ownerId', '==', ownerId),
      orderBy('createdAt', 'desc'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StudyPlanDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateStudyPlan(
  ownerId: string,
  planId: string,
  updates: { title: string; examDate: string; hoursPerDay: number; days: StudyPlanDay[] },
): Promise<void> {
  const path = `users/${ownerId}/studyPlans/${planId}`;
  try {
    await updateDoc(doc(db, 'users', ownerId, 'studyPlans', planId), {
      title: updates.title.trim().slice(0, 200),
      examDate: updates.examDate.trim().slice(0, 40),
      hoursPerDay: Math.max(0.5, Math.min(16, Number(updates.hoursPerDay) || 2)),
      days: updates.days.slice(0, 30),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudyPlan(ownerId: string, planId: string): Promise<void> {
  const path = `users/${ownerId}/studyPlans/${planId}`;
  try {
    await deleteDoc(doc(db, 'users', ownerId, 'studyPlans', planId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Generated Study Notes Subcollection ----------

export async function saveStudyNote(params: {
  ownerId: string;
  subject: string;
  title: string;
  language: string;
  summary: string;
  contentMarkdown: string;
  keyConcepts: string[];
  revisionPoints: string[];
}): Promise<StudyNoteDoc> {
  const id = makeSafeId('snote');
  const path = `users/${params.ownerId}/studyNotes/${id}`;
  const payload = {
    id,
    ownerId: params.ownerId,
    subject: params.subject.trim().slice(0, 120) || 'General',
    title: params.title.trim().slice(0, 240) || 'Study Notes',
    language: params.language.trim().slice(0, 60) || 'English',
    summary: params.summary.trim().slice(0, 2500),
    contentMarkdown: params.contentMarkdown.slice(0, 45000),
    keyConcepts: params.keyConcepts.slice(0, 40),
    revisionPoints: params.revisionPoints.slice(0, 40),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', params.ownerId, 'studyNotes', id), payload);
    return payload as StudyNoteDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listStudyNotes(ownerId: string): Promise<StudyNoteDoc[]> {
  const path = `users/${ownerId}/studyNotes`;
  try {
    const q = query(
      collection(db, 'users', ownerId, 'studyNotes'),
      where('ownerId', '==', ownerId),
      orderBy('createdAt', 'desc'),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StudyNoteDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteStudyNote(ownerId: string, noteId: string): Promise<void> {
  const path = `users/${ownerId}/studyNotes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'users', ownerId, 'studyNotes', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Interview Practice History Subcollection ----------

export async function saveInterviewSession(params: {
  ownerId: string;
  role: string;
  level: string;
  language: string;
  question: string;
  userAnswer: string;
  score: number;
  feedback: string;
  sampleAnswer: string;
}): Promise<InterviewSessionDoc> {
  const id = makeSafeId('int');
  const path = `users/${params.ownerId}/interviewSessions/${id}`;
  const payload = {
    id,
    ownerId: params.ownerId,
    role: params.role.trim().slice(0, 160),
    level: params.level.trim().slice(0, 60),
    language: params.language.trim().slice(0, 60) || 'English',
    question: params.question.trim().slice(0, 2000),
    userAnswer: params.userAnswer.trim().slice(0, 8000),
    score: Math.max(0, Math.min(10, Number(params.score) || 0)),
    feedback: params.feedback.trim().slice(0, 4000),
    sampleAnswer: params.sampleAnswer.trim().slice(0, 4000),
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', params.ownerId, 'interviewSessions', id), payload);
    return payload as InterviewSessionDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listInterviewSessions(ownerId: string): Promise<InterviewSessionDoc[]> {
  const path = `users/${ownerId}/interviewSessions`;
  try {
    const q = query(
      collection(db, 'users', ownerId, 'interviewSessions'),
      where('ownerId', '==', ownerId),
      orderBy('createdAt', 'desc'),
      limit(40),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as InterviewSessionDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteInterviewSession(ownerId: string, sessionId: string): Promise<void> {
  const path = `users/${ownerId}/interviewSessions/${sessionId}`;
  try {
    await deleteDoc(doc(db, 'users', ownerId, 'interviewSessions', sessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- User Personalization Preferences ----------

export async function getUserPreferences(ownerId: string): Promise<UserPreferencesDoc | null> {
  const path = `users/${ownerId}/preferences/main`;
  try {
    const snap = await getDoc(doc(db, 'users', ownerId, 'preferences', 'main'));
    return snap.exists() ? (snap.data() as UserPreferencesDoc) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserPreferences(
  ownerId: string,
  prefs: {
    personalizationEnabled: boolean;
    preferredComplexity: 'simple' | 'standard' | 'advanced';
    learningGoal: string;
    favoriteTools: HistoryToolKey[];
    recentTools: HistoryToolKey[];
    chatHistoryEnabled?: boolean;
  },
): Promise<UserPreferencesDoc> {
  const path = `users/${ownerId}/preferences/main`;
  const payload: Record<string, unknown> = {
    id: 'main',
    ownerId,
    personalizationEnabled: Boolean(prefs.personalizationEnabled),
    preferredComplexity: prefs.preferredComplexity,
    learningGoal: prefs.learningGoal.trim().slice(0, 400),
    favoriteTools: Array.from(new Set(prefs.favoriteTools)).slice(0, 30),
    recentTools: Array.from(new Set(prefs.recentTools)).slice(0, 20),
    updatedAt: serverTimestamp(),
  };
  if (typeof prefs.chatHistoryEnabled === 'boolean') {
    payload.chatHistoryEnabled = prefs.chatHistoryEnabled;
  }
  try {
    await setDoc(doc(db, 'users', ownerId, 'preferences', 'main'), payload);
    return payload as unknown as UserPreferencesDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------- Shared Study Workspaces (Owner & Invited Members Only) ----------

export async function createWorkspace(params: {
  ownerId: string;
  ownerEmail: string;
  title: string;
  description: string;
  memberEmails?: string[];
}): Promise<WorkspaceDoc> {
  const id = makeSafeId('ws');
  const path = `workspaces/${id}`;
  const cleanEmails = Array.from(
    new Set(
      [params.ownerEmail, ...(params.memberEmails ?? [])]
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.includes('@') && e.length <= 254),
    ),
  ).slice(0, 25);

  const payload = {
    id,
    ownerId: params.ownerId,
    ownerEmail: params.ownerEmail.trim().toLowerCase().slice(0, 254),
    title: params.title.trim().slice(0, 160) || 'Study Workspace',
    description: params.description.trim().slice(0, 600),
    memberEmails: cleanEmails,
    memberUids: [params.ownerId],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'workspaces', id), payload);
    return payload as WorkspaceDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listAccessibleWorkspaces(
  uid: string,
  email: string,
): Promise<WorkspaceDoc[]> {
  const map = new Map<string, WorkspaceDoc>();
  try {
    const ownedSnap = await getDocs(
      query(collection(db, 'workspaces'), where('ownerId', '==', uid), limit(30)),
    );
    ownedSnap.docs.forEach((d) => map.set(d.id, d.data() as WorkspaceDoc));
  } catch {
    // ignore if index missing temporarily
  }
  if (email.trim()) {
    try {
      const invitedSnap = await getDocs(
        query(
          collection(db, 'workspaces'),
          where('memberEmails', 'array-contains', email.trim().toLowerCase()),
          limit(30),
        ),
      );
      invitedSnap.docs.forEach((d) => map.set(d.id, d.data() as WorkspaceDoc));
    } catch {
      // unverified emails are denied by rules — silently return owned workspaces only
    }
  }
  return Array.from(map.values());
}

export async function updateWorkspaceDetails(
  workspaceId: string,
  updates: {
    ownerId: string;
    ownerEmail: string;
    title: string;
    description: string;
    memberEmails: string[];
    memberUids: string[];
    createdAt: unknown;
  },
): Promise<void> {
  const path = `workspaces/${workspaceId}`;
  const cleanEmails = Array.from(
    new Set(
      [updates.ownerEmail, ...updates.memberEmails]
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.includes('@') && e.length <= 254),
    ),
  ).slice(0, 25);

  try {
    await updateDoc(doc(db, 'workspaces', workspaceId), {
      title: updates.title.trim().slice(0, 160),
      description: updates.description.trim().slice(0, 600),
      memberEmails: cleanEmails,
      memberUids: Array.from(new Set([updates.ownerId, ...updates.memberUids])).slice(0, 25),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWorkspace(workspaceId: string): Promise<void> {
  const path = `workspaces/${workspaceId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addWorkspaceNote(params: {
  workspaceId: string;
  authorId: string;
  authorEmail: string;
  title: string;
  content: string;
  category: 'note' | 'summary' | 'resource' | 'question';
}): Promise<WorkspaceNoteDoc> {
  const id = makeSafeId('wn');
  const path = `workspaces/${params.workspaceId}/notes/${id}`;
  const payload = {
    id,
    workspaceId: params.workspaceId,
    authorId: params.authorId,
    authorEmail: params.authorEmail.trim().toLowerCase().slice(0, 254),
    title: params.title.trim().slice(0, 200),
    content: params.content.trim().slice(0, 20000),
    category: params.category,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'workspaces', params.workspaceId, 'notes', id), payload);
    return payload as WorkspaceNoteDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listWorkspaceNotes(workspaceId: string): Promise<WorkspaceNoteDoc[]> {
  const path = `workspaces/${workspaceId}/notes`;
  try {
    const q = query(
      collection(db, 'workspaces', workspaceId, 'notes'),
      orderBy('createdAt', 'desc'),
      limit(80),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as WorkspaceNoteDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteWorkspaceNote(workspaceId: string, noteId: string): Promise<void> {
  const path = `workspaces/${workspaceId}/notes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'notes', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}


