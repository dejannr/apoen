'use client';

import { FormEvent, useEffect, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { gameModeLabels } from '@/domain/game-copy';

type Mode = 'EDGE' | 'CONFIDENCE' | 'ORDER' | 'HIGH_LOW';
type Category = { id: string; name: string; isActive: boolean };
type QuestionDraft = {
  mode: Mode; categoryId: string; prompt: string; title: string; target: string; unit: string;
  referenceLabel: string; referenceValue: string; scale: number; pickCount: number; minSelect: number; optionsText: string;
};
type QuizSet = {
  id: string; playDate: string; status: string; editableAfterToday: boolean;
  mapVersionId?: string|null; rulesSnapshot?: unknown;
  territoryChallenges?: { id:string }[];
  puzzle: { assetId: string; answer: string; explanation?:string; acceptedAnswers: unknown; tileRows?:number; tileColumns?:number; _count?:{tiles:number} } | null;
  challenges: any[];
};

const modes: Mode[] = ['EDGE', 'CONFIDENCE', 'ORDER', 'HIGH_LOW'];
const optionHint: Record<Mode, string> = {
  EDGE: 'Jedna opcija po redu: tekst | broj. Primer: Beograd | 1166',
  CONFIDENCE: 'Jedna tvrdnja po redu: tvrdnja | tačno ili netačno',
  ORDER: 'Unesi 4 stavke, svaku u pravilnom redosledu, po jednu u redu.',
  HIGH_LOW: 'Unesi 6 opcija: tekst | broj. Primer: Dunav | 2850',
};
const freshQuestion = (position: number): QuestionDraft => ({
  mode: modes[(position - 1) % 4], categoryId: '', prompt: '', title: '', target: '', unit: '',
  referenceLabel: '', referenceValue: '', scale: 0, pickCount: 2, minSelect: 1, optionsText: '',
});
function tomorrowInBelgrade() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Belgrade', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const get = (name: string) => parts.find((part) => part.type === name)?.value ?? '';
  return new Date(Date.UTC(Number(get('year')), Number(get('month')) - 1, Number(get('day')) + 1)).toISOString().slice(0, 10);
}
function hasQuestionInput(q: QuestionDraft) {
  return Boolean(q.categoryId || q.prompt.trim() || q.optionsText.trim() || q.target.trim() || q.referenceLabel.trim() || q.referenceValue.trim());
}
function parseOptions(q: QuestionDraft, position: number) {
  const rows = q.optionsText.split('\n').map((line) => line.trim()).filter(Boolean);
  if (q.mode === 'EDGE' && (rows.length < 3 || rows.length > 12 || q.pickCount >= rows.length)) throw new Error(`${position}. pitanje: „Na ivici” traži 3–12 opcija, a broj izbora mora biti manji od broja opcija.`);
  if (q.mode === 'CONFIDENCE' && (rows.length < 4 || rows.length > 12)) throw new Error(`${position}. pitanje: unesi 4–12 tvrdnji.`);
  if (q.mode === 'ORDER' && rows.length !== 4) throw new Error(`${position}. pitanje: unesi tačno 4 stavke pravilnim redom.`);
  if (q.mode === 'HIGH_LOW' && rows.length !== 6) throw new Error(`${position}. pitanje: unesi tačno 6 opcija.`);
  const options = rows.map((row) => {
    const [label, raw] = q.mode === 'ORDER' ? [row, ''] : row.split('|').map((part) => part.trim());
    if (q.mode === 'EDGE' || q.mode === 'HIGH_LOW') {
      if (!label || !raw || !/^-?\d+$/.test(raw)) throw new Error(`${position}. pitanje: svaka opcija mora imati tekst i ceo broj, razdvojene znakom |.`);
      return { label, value: raw };
    }
    if (q.mode === 'CONFIDENCE') {
      const answer = raw?.toLocaleLowerCase('sr-Latn');
      if (!label || !answer || !['tačno', 'netacno', 'netačno', 'tacno', 'da', 'ne'].includes(answer)) throw new Error(`${position}. pitanje: uz svaku tvrdnju napiši „tačno” ili „netačno”.`);
      return { label, correct: ['tačno', 'tacno', 'da'].includes(answer) };
    }
    return { label };
  });
  if (q.mode === 'CONFIDENCE' && (options.filter((o) => 'correct' in o && o.correct).length !== 8 || !options.some((o) => 'correct' in o && !o.correct))) throw new Error(`${position}. pitanje: označi tačno 8 tačnih tvrdnji i najmanje jednu netačnu.`);
  if (q.mode === 'HIGH_LOW' && (!/^-?\d+$/.test(q.referenceValue) || options.some((o) => 'value' in o && o.value === q.referenceValue))) throw new Error(`${position}. pitanje: unesi referentnu vrednost koja se razlikuje od svih opcija.`);
  if (q.mode === 'EDGE' && (!/^\d+$/.test(q.target) || Number(q.target) <= 0)) throw new Error(`${position}. pitanje: ciljna vrednost mora biti pozitivan ceo broj.`);
  return options;
}

export default function DayPackageEditor({ initialSetId }: { initialSetId?: string }) {
  const router = useRouter();
  const [setId, setSetId] = useState(initialSetId ?? '');
  const [categories, setCategories] = useState<Category[]>([]);
  const [questions, setQuestions] = useState<QuestionDraft[]>(Array.from({ length: 8 }, (_, index) => freshQuestion(index + 1)));
  const [selectedDate, setSelectedDate] = useState('');
  const [puzzleAnswer, setPuzzleAnswer] = useState('');
  const [puzzleExplanation, setPuzzleExplanation] = useState('');
  const [acceptedAnswers, setAcceptedAnswers] = useState('');
  const [puzzleTileRows, setPuzzleTileRows] = useState(8);
  const [puzzleTileColumns, setPuzzleTileColumns] = useState(10);
  const [previewPercent, setPreviewPercent] = useState(50);
  const [uploadedImagePreview, setUploadedImagePreview] = useState('');
  const [hasMapSetup, setHasMapSetup] = useState(false);
  const [hasPuzzleTiles, setHasPuzzleTiles] = useState(false);
  const [assetId, setAssetId] = useState('');
  const [minimumDate, setMinimumDate] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(Boolean(initialSetId));
  const [status, setStatus] = useState('DRAFT');
  const [editable, setEditable] = useState(!initialSetId);
  const [savedQuestionCount, setSavedQuestionCount] = useState(0);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    Promise.resolve().then(() => setMinimumDate(tomorrowInBelgrade()));
    fetch('/api/admin/categories').then((response) => response.json()).then((data) => setCategories(Array.isArray(data) ? data : []));
    if (!initialSetId) return;
    fetch('/api/admin/sets').then((response) => response.json()).then((rows: QuizSet[]) => {
      const set = Array.isArray(rows) ? rows.find((row) => row.id === initialSetId) : undefined;
      if (!set) { setMessage('Kviz nije pronađen.'); return; }
      setSetId(set.id); setSelectedDate(set.playDate.slice(0, 10)); setStatus(set.status); setEditable(set.status === 'DRAFT' && set.editableAfterToday);
      setSavedQuestionCount(set.challenges.length);
      setAssetId(set.puzzle?.assetId ?? ''); setPuzzleAnswer(set.puzzle?.answer ?? '');
      setPuzzleExplanation(set.puzzle?.explanation ?? '');
      setPuzzleTileRows(set.puzzle?.tileRows ?? 8); setPuzzleTileColumns(set.puzzle?.tileColumns ?? 10);
      setHasMapSetup(Boolean(set.mapVersionId && set.rulesSnapshot && set.territoryChallenges?.length === 8));
      setHasPuzzleTiles(Boolean(set.puzzle && set.puzzle._count?.tiles === (set.puzzle.tileRows ?? 8) * (set.puzzle.tileColumns ?? 10)));
      setAcceptedAnswers(Array.isArray(set.puzzle?.acceptedAnswers) ? set.puzzle.acceptedAnswers.join(', ') : '');
      const filled = Array.from({ length: 8 }, (_, index) => freshQuestion(index + 1));
      for (const challenge of set.challenges ?? []) {
        const config = challenge.publicConfig as Record<string, unknown>;
        const options = challenge.mode === 'ORDER' ? [...challenge.options].sort((a: any, b: any) => a.orderRank - b.orderRank) : challenge.options;
        filled[challenge.position - 1] = {
          mode: challenge.mode, categoryId: challenge.categoryId, prompt: challenge.prompt, title: challenge.title,
          target: String(config.target ?? ''), unit: String(config.unit ?? config.criterion ?? ''),
          referenceLabel: String(config.referenceLabel ?? ''), referenceValue: String(config.referenceValue ?? ''), scale: Number(config.scale ?? 0),
          pickCount: Number(config.pickCount ?? 2), minSelect: Number(config.minSelect ?? 1),
          optionsText: options.map((option: any) => challenge.mode === 'EDGE' || challenge.mode === 'HIGH_LOW' ? `${option.label} | ${option.numericValue ?? ''}` : challenge.mode === 'CONFIDENCE' ? `${option.label} | ${option.correctFlag ? 'Tačno' : 'Netačno'}` : option.label).join('\n'),
        };
      }
      try {
        const savedDraft = localStorage.getItem(`apoen:admin-quiz-draft:${set.id}`);
        if (savedDraft) {
          const draft = JSON.parse(savedDraft);
          if (Array.isArray(draft.questions) && draft.questions.length === 8) filled.splice(0, 8, ...draft.questions);
          setPuzzleAnswer(draft.puzzleAnswer ?? set.puzzle?.answer ?? '');
          setAcceptedAnswers(draft.acceptedAnswers ?? '');
          setPuzzleExplanation(draft.puzzleExplanation ?? set.puzzle?.explanation ?? '');
          setPuzzleTileRows(draft.puzzleTileRows ?? set.puzzle?.tileRows ?? 8); setPuzzleTileColumns(draft.puzzleTileColumns ?? set.puzzle?.tileColumns ?? 10);
        }
      } catch { /* Ignore an invalid browser-side draft and use saved quiz data. */ }
      setQuestions(filled);
      setDirty(false);
    }).catch(() => setMessage('Kviz nije mogao da se učita.')).finally(() => setLoading(false));
  }, [initialSetId]);

  useEffect(() => () => {
    if (uploadedImagePreview.startsWith('blob:')) URL.revokeObjectURL(uploadedImagePreview);
  }, [uploadedImagePreview]);

  useEffect(() => {
    if (!setId || loading || !editable) return;
    localStorage.setItem(`apoen:admin-quiz-draft:${setId}`, JSON.stringify({ questions, puzzleAnswer, puzzleExplanation, acceptedAnswers, puzzleTileRows, puzzleTileColumns }));
  }, [setId, loading, editable, questions, puzzleAnswer, puzzleExplanation, acceptedAnswers, puzzleTileRows, puzzleTileColumns]);

  function update(index: number, key: keyof QuestionDraft, value: string | number) {
    setDirty(true);
    setQuestions((current) => current.map((question, i) => i === index ? { ...question, [key]: value } : question));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage(''); setBusy(true);
    try {
      const image = new FormData(event.currentTarget).get('image');
      if (!selectedDate) throw new Error('Izaberi datum kviza.');
      const hasImage = image instanceof File && image.size > 0;
      if (hasImage && !puzzleAnswer.trim()) throw new Error('Unesi odgovor za sliku koju si dodao.');
      const packageQuestions: Record<string, unknown>[] = [];
      const skipped: number[] = [];
      const skippedPuzzleAnswer = Boolean(puzzleAnswer.trim() && !assetId && !hasImage);
      for (const [index, question] of questions.entries()) {
        if (!hasQuestionInput(question)) continue;
        try {
          if (!question.categoryId || !question.prompt.trim()) throw new Error('nedostaje oblast ili tekst pitanja');
          packageQuestions.push({ position: index + 1, mode: question.mode, categoryId: question.categoryId, prompt: question.prompt, title: question.title,
            target: question.target, unit: question.unit, referenceLabel: question.referenceLabel, referenceValue: question.referenceValue,
            scale: question.scale, pickCount: question.pickCount, minSelect: question.minSelect, options: parseOptions(question, index + 1) });
        } catch (error) {
          skipped.push(index + 1);
        }
      }
      const payload = { ...(setId ? { setId } : {}), playDate: selectedDate,
        puzzleAnswer: (hasImage || assetId) ? puzzleAnswer : undefined,
        puzzleExplanation,
        puzzleTileRows,
        puzzleTileColumns,
        acceptedAnswers: acceptedAnswers.split(',').map((answer) => answer.trim()).filter(Boolean), questions: packageQuestions };
      const body = new FormData();
      if (hasImage && image instanceof File) body.set('image', image);
      body.set('package', JSON.stringify(payload));
      const response = await fetch('/api/admin/day-packages', { method: setId ? 'PUT' : 'POST', body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.details ? `${result.error}: ${Array.isArray(result.details) ? result.details.join(' ') : JSON.stringify(result.details)}` : result.error || 'Nacrt nije sačuvan.');
      if (!setId) {
        localStorage.setItem(`apoen:admin-quiz-draft:${result.id}`, JSON.stringify({ questions, puzzleAnswer, puzzleExplanation, acceptedAnswers, puzzleTileRows, puzzleTileColumns }));
        setSetId(result.id); router.replace(`/admin/sets/${result.id}`);
      }
      setAssetId(result.assetId ?? assetId);
      setSavedQuestionCount(result.savedQuestionCount ?? packageQuestions.length);
      if (packageQuestions.length) setHasMapSetup(false);
      if (hasImage || assetId) setHasPuzzleTiles(Boolean(result.tileCount === puzzleTileRows * puzzleTileColumns));
      setDirty(false);
      const notes = [skipped.length ? `Nedovršena pitanja ${skipped.join(', ')} ostala su zapamćena u ovom pregledaču.` : '', skippedPuzzleAnswer ? 'Odgovor za sliku čeka da dodaš sliku.' : ''].filter(Boolean);
      setMessage(notes.length ? `Nacrt je sačuvan. ${notes.join(' ')}` : 'Nacrt je sačuvan. Možeš ga dopuniti kasnije.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Nacrt nije sačuvan.');
    } finally { setBusy(false); }
  }

  async function publish() {
    setBusy(true); setMessage('');
    const response = await fetch(`/api/admin/sets/${setId}/publish`, { method: 'POST' });
    const result = await response.json();
    setBusy(false);
    if (!response.ok) { setMessage(result.details?.join(' ') ?? 'Kviz još nije spreman za objavu.'); return; }
    localStorage.removeItem(`apoen:admin-quiz-draft:${setId}`);
    router.push('/admin/sets');
  }

  const isComplete = Boolean(assetId && puzzleAnswer.trim() && savedQuestionCount === 8 && hasMapSetup && hasPuzzleTiles && !dirty);
  const imagePreview = uploadedImagePreview || (assetId ? `/api/admin/assets/${assetId}` : '');
  const previewTileCount = Math.max(1, puzzleTileRows * puzzleTileColumns);
  const previewOrder = Array.from({ length: previewTileCount }, (_, index) => index).sort((a, b) => (((a + 1) * 2_654_435_761) >>> 0) - (((b + 1) * 2_654_435_761) >>> 0));
  const previewVisible = new Set(previewOrder.slice(0, Math.floor(previewTileCount * previewPercent / 100)));

  return <main className="admin-content">
    <p className="eyebrow">ADMINISTRACIJA · DNEVNI KVIZOVI</p>
    <div className="editor-title"><div><h1>{setId ? `Kviz · ${selectedDate || '…'}` : 'Novi kviz'}</h1><p>{setId ? 'Dopuni ovaj dnevni kviz i sačuvaj izmene.' : 'Odaberi datum, pa popuni sve sada ili nastavi kasnije.'}</p></div>{setId && <span className={`completion ${isComplete ? 'complete' : 'incomplete'}`}>{isComplete ? 'Potpun kviz' : 'Nepotpun kviz'}</span>}</div>
    {loading ? <section className="panel"><p>Učitavam kviz…</p></section> : <form className="panel day-package-form" onSubmit={(event) => void submit(event)}>
    <div className="package-top-fields">
        <label>Datum kviza<input name="playDate" type="date" min={minimumDate || undefined} value={selectedDate} onChange={(event) => { setSelectedDate(event.target.value); setDirty(true); }} required disabled={!editable || Boolean(setId)} /></label>
        <label>Slika dnevne zagonetke<input name="image" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { setDirty(true); const file = event.currentTarget.files?.[0]; if (file) setUploadedImagePreview(URL.createObjectURL(file)); }} disabled={!editable} /><small>{assetId ? 'Ostavi prazno da zadržiš postojeću sliku.' : 'Slika može da se doda kasnije.'} PNG, JPG ili WebP do 5 MB.</small></label>
        {imagePreview && <section className="daily-puzzle-preview" aria-label="Pregled otkrivanja slike"><div className="daily-puzzle-preview-heading"><div><strong>Pregled otkrivanja</strong><small>Približan prikaz pločica pri različitom napretku.</small></div><span>{previewPercent}%</span></div><div className="daily-puzzle-preview-image" style={{aspectRatio:`${puzzleTileColumns}/${puzzleTileRows}`,gridTemplateColumns:`repeat(${puzzleTileColumns}, minmax(0,1fr))`,gridTemplateRows:`repeat(${puzzleTileRows}, minmax(0,1fr))`}}><Image src={imagePreview} alt="" fill sizes="(max-width: 700px) 100vw, 320px" unoptimized />{Array.from({length:previewTileCount},(_,index)=><span key={index} className={previewVisible.has(index)?'revealed':''} aria-hidden="true" />)}</div><div className="daily-puzzle-preview-controls" aria-label="Procenat otkrivene slike">{[0,25,50,75,100].map((percent)=><button type="button" className={previewPercent===percent?'selected':''} aria-pressed={previewPercent===percent} key={percent} onClick={()=>setPreviewPercent(percent)}>{percent}%</button>)}</div></section>}
        <label>Odgovor za sliku<input name="puzzleAnswer" value={puzzleAnswer} onChange={(event) => { setPuzzleAnswer(event.target.value); setDirty(true); }} placeholder="Na primer: planeta Saturn" maxLength={80} disabled={!editable} /></label>
        <label>Objašnjenje posle pogotka<textarea value={puzzleExplanation} onChange={(event) => { setPuzzleExplanation(event.target.value); setDirty(true); }} maxLength={500} placeholder="Opciono objašnjenje koje se vidi tek kad igrač pogodi." disabled={!editable} /></label>
        <label>Prihvaćene varijante<input name="acceptedAnswers" value={acceptedAnswers} onChange={(event) => { setAcceptedAnswers(event.target.value); setDirty(true); }} placeholder="Odvojene zarezom (opciono)" disabled={!editable} /><small>Unos do 160 znakova po varijanti. Alias-i nisu javni.</small></label>
        <label>Redovi pločica<input type="number" min="1" max="20" value={puzzleTileRows} onChange={(event) => { setPuzzleTileRows(Number(event.target.value)); setDirty(true); }} disabled={!editable} /></label>
        <label>Kolone pločica<input type="number" min="1" max="20" value={puzzleTileColumns} onChange={(event) => { setPuzzleTileColumns(Number(event.target.value)); setDirty(true); }} disabled={!editable} /></label>
      </div>
      <div className="package-heading question-list-heading"><span>8</span><div><h2>Pitanja <small>{savedQuestionCount}/8 sačuvano</small></h2><p>Možeš da popuniš samo neka pitanja, sačuvaš nacrt i nastaviš kasnije. Nedovršena polja čuvaju se u ovom pregledaču.</p></div></div>
      <div className="package-question-list">
        {questions.map((question, index) => <fieldset className="package-question" key={index} disabled={!editable}>
          <legend><b>{String(index + 1).padStart(2, '0')}</b><span>{index < 4 ? 'PRVO POLUVREME' : 'DRUGO POLUVREME'}</span></legend>
          <label>Tip pitanja<select value={question.mode} onChange={(event) => update(index, 'mode', event.target.value as Mode)}>{modes.map((mode) => <option key={mode} value={mode}>{gameModeLabels[mode]}</option>)}</select></label>
          <label>Oblast<select value={question.categoryId} onChange={(event) => update(index, 'categoryId', event.target.value)}><option value="">Izaberi oblast</option>{categories.filter((category) => category.isActive).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
          <label>Pitanje<textarea value={question.prompt} onChange={(event) => update(index, 'prompt', event.target.value)} maxLength={3000} placeholder="Unesi tekst pitanja…" /></label>
          {question.mode === 'EDGE' && <div className="package-fields-row"><label>Ciljna vrednost<input value={question.target} onChange={(event) => update(index, 'target', event.target.value)} inputMode="numeric" placeholder="npr. 100" /></label><label>Jedinica<input value={question.unit} onChange={(event) => update(index, 'unit', event.target.value)} placeholder="npr. kilometara" /></label><label>Broj izbora<input type="number" min="1" max="11" value={question.pickCount} onChange={(event) => update(index, 'pickCount', Number(event.target.value))} /></label></div>}
          {question.mode === 'CONFIDENCE' && <label>Najmanji broj tvrdnji koje igrač mora da izabere<input type="number" min="1" max="12" value={question.minSelect} onChange={(event) => update(index, 'minSelect', Number(event.target.value))} /></label>}
          {question.mode === 'ORDER' && <label>Po čemu se ređaju stavke<input value={question.unit} onChange={(event) => update(index, 'unit', event.target.value)} placeholder="npr. od najstarije ka najnovijoj" /></label>}
          {question.mode === 'HIGH_LOW' && <div className="package-fields-row"><label>Referentna stavka<input value={question.referenceLabel} onChange={(event) => update(index, 'referenceLabel', event.target.value)} placeholder="npr. Neptun" /></label><label>Njena vrednost<input value={question.referenceValue} onChange={(event) => update(index, 'referenceValue', event.target.value)} inputMode="numeric" placeholder="npr. 49528" /></label><label>Jedinica<input value={question.unit} onChange={(event) => update(index, 'unit', event.target.value)} placeholder="npr. kilometara" /></label></div>}
          {(question.mode === 'EDGE' || question.mode === 'HIGH_LOW') && <label>Preciznost decimala<input type="number" min="0" max="9" value={question.scale} onChange={(event) => update(index, 'scale', Number(event.target.value))} /></label>}
          <label className="package-options-label">Odgovori i vrednosti<textarea className="package-options" value={question.optionsText} onChange={(event) => update(index, 'optionsText', event.target.value)} placeholder={optionHint[question.mode]} rows={question.mode === 'CONFIDENCE' ? 9 : 6} /><small>{optionHint[question.mode]}</small></label>
        </fieldset>)}
      </div>
      <div className="package-submit"><p>Nacrt može da bude nepotpun. Za objavu su potrebni slika i svih osam ispravnih pitanja.</p><div>{editable && <button className="button" disabled={busy}>{busy ? 'Čuvam…' : 'Sačuvaj nacrt'}</button>}{setId && status === 'DRAFT' && editable && <button type="button" className="button secondary" disabled={!isComplete || busy} onClick={() => void publish()}>{busy ? 'Objavljujem…' : dirty ? 'Prvo sačuvaj izmene' : 'Objavi kviz'}</button>}</div></div>
      {message && <p role="status" className="admin-message">{message}</p>}
    </form>}
  </main>;
}
