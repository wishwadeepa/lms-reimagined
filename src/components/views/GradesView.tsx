import {Award, GraduationCap, LogIn} from 'lucide-react';
import type {BadgeItem, CourseGradeSummary, GradeItem} from '../../types/lms';
import {Card} from '../ui/card';
import {Button} from '../ui/button';
import {Progress} from '../ui/progress';

interface GradesViewProps {
  grades: GradeItem[];
  courseGrades: CourseGradeSummary[];
  badges: BadgeItem[];
  isLive: boolean;
  onOpenSignIn: () => void;
}

export function GradesView({
  grades,
  courseGrades,
  badges,
  isLive,
  onOpenSignIn,
}: GradesViewProps) {
  if (!isLive) {
    return (
      <Card className="flex flex-col items-center justify-center p-12 text-center sm:p-16">
        <div className="flex h-12 w-12 items-center justify-center rounded-[16px] bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
          <GraduationCap className="h-5 w-5" />
        </div>
        <h1 className="mt-4 text-xl font-semibold tracking-tight">Grades & Badges</h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          Your course grades, assessment feedback, and earned badges are private to your lms.tech.cmb.ac.lk account.
        </p>
        <Button type="button" className="mt-6" onClick={onOpenSignIn}>
          <LogIn className="h-4 w-4" />
          Sign in to view grades
        </Button>
      </Card>
    );
  }

  const scored = grades.filter((g) => g.percentage !== null);
  const averagePct =
    scored.length > 0
      ? Math.round(scored.reduce((sum, g) => sum + (g.percentage || 0), 0) / scored.length)
      : null;

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-3">
        <Card className="p-6">
          <p className="text-xs font-medium text-muted-foreground">Overall average</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">
            {averagePct !== null ? `${averagePct}%` : '—'}
          </p>
          {averagePct !== null ? <Progress value={averagePct} className="mt-3 h-1.5" /> : null}
        </Card>
        <Card className="p-6">
          <p className="text-xs font-medium text-muted-foreground">Graded items</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{scored.length}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Across {new Set(grades.map((g) => g.courseId)).size || courseGrades.length} courses
          </p>
        </Card>
        <Card className="p-6">
          <p className="text-xs font-medium text-muted-foreground">Earned badges</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{badges.length}</p>
          <p className="mt-1 text-xs text-muted-foreground">Faculty distinctions</p>
        </Card>
      </section>

      {courseGrades.length > 0 ? (
        <section className="space-y-3">
          <h2 className="px-1 text-lg font-semibold tracking-tight">Course overview grades</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {courseGrades.map((cg) => (
              <Card key={cg.courseId} className="flex items-center justify-between gap-4 p-5">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-muted-foreground">
                    {cg.courseCode}
                  </p>
                  <p className="mt-0.5 truncate text-sm font-medium text-foreground">
                    {cg.courseName}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-lg font-semibold text-sky-700 dark:text-sky-300 tabular-nums">
                  {cg.grade}
                </span>
              </Card>
            ))}
          </div>
        </section>
      ) : null}

      <Card className="overflow-hidden p-0">
        <div className="border-b border-slate-900/6 px-6 py-5 dark:border-white/8">
          <h1 className="text-xl font-semibold tracking-tight">Grade report</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Continuous assessments, labs, quizzes, and coursework feedback
          </p>
        </div>

        {grades.length === 0 ? (
          <div className="p-12 text-center text-sm text-muted-foreground">
            No detailed grade items are published for this account yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-900/6 text-xs font-medium text-muted-foreground dark:border-white/8">
                  <th className="px-6 py-3.5">Course</th>
                  <th className="px-6 py-3.5">Assessment</th>
                  <th className="px-6 py-3.5">Type</th>
                  <th className="px-6 py-3.5 text-right">Score</th>
                  <th className="px-6 py-3.5 text-right">Grade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/6 dark:divide-white/8">
                {grades.map((g) => (
                  <tr
                    key={g.id}
                    className="transition-colors hover:bg-white/45 dark:hover:bg-white/[0.04]"
                  >
                    <td className="px-6 py-4">
                      <p className="font-mono text-xs font-semibold text-foreground">
                        {g.courseCode}
                      </p>
                      <p className="text-xs text-muted-foreground">{g.courseName}</p>
                    </td>
                    <td className="px-6 py-4">
                      <p className="font-medium text-foreground">{g.itemName}</p>
                      {g.feedback ? (
                        <p className="mt-0.5 text-xs text-muted-foreground">{g.feedback}</p>
                      ) : null}
                    </td>
                    <td className="px-6 py-4 text-xs text-muted-foreground">{g.category}</td>
                    <td className="px-6 py-4 text-right font-mono text-xs text-foreground tabular-nums">
                      {g.score !== null ? `${g.score} / ${g.maxScore}` : 'Pending'}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <span className="font-semibold text-sky-700 dark:text-sky-300 tabular-nums">
                        {g.letter}
                      </span>
                      {g.percentage !== null ? (
                        <span className="ml-1.5 text-xs text-muted-foreground tabular-nums">
                          {g.percentage}%
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {badges.length > 0 ? (
        <section className="space-y-4">
          <h2 className="px-1 text-lg font-semibold tracking-tight">Badges & honors</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {badges.map((badge) => (
              <Card key={badge.id} className="p-5">
                <div className="flex items-start gap-3.5">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-gradient-to-br ${badge.accent} text-white shadow-sm`}
                  >
                    <Award className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">{badge.name}</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {badge.issuer} · {badge.dateEarned}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {badge.description}
                    </p>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
