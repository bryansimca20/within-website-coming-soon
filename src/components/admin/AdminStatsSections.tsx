import { type IAnswers, type IScopeStats, OTHER_CITIES } from "@/app/utils/sample-stats";
import { OPTION_LABEL } from "@/components/sample/utils/sample-copy";

import { AdminStatsBars, type IStatsBar } from "./AdminStatsBars";
import { AdminStatsCard, AdminStatsEmpty } from "./AdminStatsCard";
import { AdminStatsSplit } from "./AdminStatsSplit";
import { AdminStatsWritten } from "./AdminStatsWritten";
import { countOf, formatAverage, percentOf, shareOf } from "./utils/stats-format";

const STARS = [5, 4, 3, 2, 1];
const NO_FORMS = "No forms yet.";
/** Clubs shown as bars; the rest wait in the closed list of every answer. */
const TOP_CLUBS = 8;
const OTHER_LABEL = "What they wrote under Other";

function label(labels: Record<string, string>, key: string): string {
  return labels[key] ?? key;
}

/** Bars for one question, every share against the people who answered it. */
function answerBars(answers: IAnswers, labels: Record<string, string>): IStatsBar[] {
  return answers.counts.map(({ key, count }) => ({ label: label(labels, key), primary: String(count), secondary: percentOf(count, answers.answered), fills: [{ share: shareOf(count, answers.answered), tone: "ink" }] }));
}

function Answers({ answers, labels }: { answers: IAnswers; labels: Record<string, string> }) {
  return answers.answered === 0 ? <AdminStatsEmpty>{NO_FORMS}</AdminStatsEmpty> : <AdminStatsBars rows={answerBars(answers, labels)} />;
}

function SectionTitle({ title, note }: { title: string; note: string }) {
  return (
    <div className="flex flex-col gap-0.5 pt-4">
      <h2 className="m-0 text-h3 font-medium tracking-[-0.01em] text-wi-black">{title}</h2>
      <p className="m-0 text-sm text-wi-ink-500">{note}</p>
    </div>
  );
}

interface AdminStatsSectionsProps {
  stats: IScopeStats;
}

/** What people answered on the form, then what happened after their box arrived. Shared by one batch and all batches. */
export function AdminStatsSections({ stats }: AdminStatsSectionsProps) {
  const { funnel, ratings, hopedFelt, written } = stats;
  // City names label themselves; only the summed row needs words.
  const cities = { [OTHER_CITIES]: "Other cities" };
  const averages = [
    { name: "Overall", value: ratings.average },
    { name: "Taste", value: ratings.tasteAverage },
    { name: "Effect", value: ratings.effectivenessAverage },
  ];

  return (
    <>
      <SectionTitle title="Who sent the form" note={`${funnel.people === 1 ? "" : "All "}${countOf(funnel.people, "person", "people")}, paid or not.`} />
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        <AdminStatsCard title="How they train" note={`Pick all that apply. ${stats.training.answered} answered.`}>
          <Answers answers={stats.training} labels={OPTION_LABEL.trainingType} />
          <AdminStatsWritten answers={written.training} label={OTHER_LABEL} />
        </AdminStatsCard>
        <AdminStatsCard title="How much they train">
          {stats.sessionsPerWeek.answered === 0 ? <AdminStatsEmpty>{NO_FORMS}</AdminStatsEmpty> : (
            <>
              <AdminStatsSplit title="Sessions a week" total={stats.sessionsPerWeek.answered} segments={stats.sessionsPerWeek.counts.map(({ key, count }) => ({ label: label(OPTION_LABEL.sessionsPerWeek, key), count }))} />
              <AdminStatsSplit title="Session length" total={stats.sessionLength.answered} segments={stats.sessionLength.counts.map(({ key, count }) => ({ label: label(OPTION_LABEL.sessionLength, key), count }))} />
            </>
          )}
        </AdminStatsCard>
        <AdminStatsCard title="Where they live" note="City from the delivery address." className="md:col-span-2 xl:col-span-1">
          <Answers answers={stats.cities} labels={cities} />
        </AdminStatsCard>
      </div>
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        <AdminStatsCard title="Why they want to try it" note={`Pick all that apply. ${stats.why.answered} answered.`}>
          <Answers answers={stats.why} labels={OPTION_LABEL.whyReason} />
          <AdminStatsWritten answers={written.why} label={OTHER_LABEL} />
        </AdminStatsCard>
        <AdminStatsCard title="How they heard about us" note={`Pick one. ${stats.heardFrom.answered} answered.`}>
          <Answers answers={stats.heardFrom} labels={OPTION_LABEL.heardFrom} />
          <AdminStatsWritten answers={written.heardFrom} label={OTHER_LABEL} />
        </AdminStatsCard>
        <AdminStatsCard title="Their club, crew or community" note={`Optional. ${written.clubs.answered} answered.`} className="md:col-span-2 xl:col-span-1">
          {written.clubs.answered === 0 ? <AdminStatsEmpty>No answers yet.</AdminStatsEmpty> : (
            <>
              <AdminStatsBars rows={written.clubs.groups.slice(0, TOP_CLUBS).map((group) => ({ label: group.text, primary: String(group.count), secondary: percentOf(group.count, written.clubs.answered), fills: [{ share: shareOf(group.count, written.clubs.answered), tone: "ink" }] }))} />
              {written.clubs.groups.length > TOP_CLUBS && <AdminStatsWritten answers={written.clubs} label="Every answer" />}
            </>
          )}
        </AdminStatsCard>
      </div>

      <SectionTitle title="After the box arrived" note={`${countOf(funnel.checkedIn, "person", "people")} checked in.`} />
      <div className="grid gap-6 md:grid-cols-2">
        <AdminStatsCard title="Hoped for, then felt" note={`Hoped: share of ${countOf(hopedFelt.hopedAnswered, "form", "forms")}. Felt: share of ${countOf(hopedFelt.feltAnswered, "review", "reviews")}.`}>
          {hopedFelt.hopedAnswered === 0 && hopedFelt.feltAnswered === 0 ? <AdminStatsEmpty>{NO_FORMS}</AdminStatsEmpty> : (
            <>
              <ul className="m-0 flex list-none gap-5 p-0 text-xs text-wi-ink-500">
                <li className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-[3px] bg-wi-ink-300" />Hoped for</li>
                <li className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-[3px] bg-wi-black" />Felt</li>
              </ul>
              <AdminStatsBars
                rows={hopedFelt.rows.map(({ key, hoped, felt }) => ({
                  label: label(OPTION_LABEL.hope, key),
                  primary: `${percentOf(hoped, hopedFelt.hopedAnswered)} hoped`,
                  secondary: hopedFelt.feltAnswered === 0 ? "No reviews" : `${percentOf(felt, hopedFelt.feltAnswered)} felt`,
                  fills: [{ share: shareOf(hoped, hopedFelt.hopedAnswered), tone: "soft" }, { share: shareOf(felt, hopedFelt.feltAnswered), tone: "ink" }],
                }))}
              />
              <AdminStatsWritten answers={written.hopes} label="What they hoped for under Other" />
              <AdminStatsWritten answers={written.felt} label="What they felt under Other" />
            </>
          )}
        </AdminStatsCard>
        <AdminStatsCard title="How they rated it" note={`${countOf(ratings.rated, "review", "reviews")} with stars.`}>
          {ratings.rated === 0 ? <AdminStatsEmpty>No check-ins yet.</AdminStatsEmpty> : (
            <>
              <AdminStatsBars rows={STARS.map((stars) => {
                const count = ratings.distribution[stars] ?? 0;
                return { label: stars === 1 ? "1 star" : `${stars} stars`, primary: String(count), secondary: percentOf(count, ratings.rated), fills: [{ share: shareOf(count, ratings.rated), tone: "ink" }] };
              })} />
              <dl className="m-0 grid grid-cols-3 gap-4 pt-1">
                {averages.map(({ name, value }) => (
                  <div key={name} className="flex flex-col gap-0.5">
                    <dt className="text-xs text-wi-ink-500">{name}, of 5</dt>
                    <dd className="m-0 text-h3 font-medium tabular-nums text-wi-black">{formatAverage(value)}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </AdminStatsCard>
      </div>
    </>
  );
}
