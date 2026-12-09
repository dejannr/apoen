import QuizAttempt from '@/components/quiz-attempt';

export default async function AttemptPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  return <QuizAttempt attemptId={attemptId} />;
}
