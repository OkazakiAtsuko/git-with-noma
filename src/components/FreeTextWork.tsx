import { useState } from 'react';
import type { FreeTextMiniwork } from '../episodes';
import type { Feedback } from '../player/playback';
import { FeedbackBox } from './FeedbackBox';
import { PullRequestDirection } from './PullRequestView';
import { WorkActions } from './WorkActions';

type Props = {
  work: FreeTextMiniwork;
  feedback: Feedback | null;
  onSubmit: (values: string[]) => void;
};

/**
 * 自由入力（プルリクエストのタイトルと説明）。採点はしない。
 * 送ると、自分の文章と見本を並べて、チェック項目を自分で見比べる。
 */
export function FreeTextWork({ work, feedback, onSubmit }: Props) {
  const [values, setValues] = useState<string[]>(() => work.fields.map(() => ''));
  const sent = feedback?.correct === true;
  const filled = values.every((v) => v.trim() !== '');
  const set = (i: number, value: string) => setValues(values.map((v, j) => (j === i ? value : v)));

  return (
    <section className="miniwork" data-testid="miniwork" data-id={work.id}>
      <h2 className="miniwork-prompt">{work.prompt}</h2>
      <PullRequestDirection {...work.pullRequest} />
      <div className="pr-reviewer">レビューする人：{work.pullRequest.reviewer}</div>

      {sent ? (
        <>
          <table className="free-text-compare">
            <thead>
              <tr>
                <th />
                <th>自分の文章</th>
                <th>見本</th>
              </tr>
            </thead>
            <tbody>
              {work.fields.map((field, i) => (
                <tr key={field.label}>
                  <th>{field.label}</th>
                  <td>{values[i]}</td>
                  <td>{field.sample}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <fieldset className="free-text-checks">
            <legend>自分で見比べてみよう</legend>
            {work.checks.map((check) => (
              <label key={check.label}>
                <input type="checkbox" /> <strong>{check.label}</strong>：{check.text}
              </label>
            ))}
          </fieldset>
        </>
      ) : (
        <>
          <div className="free-text-fields">
            {work.fields.map((field, i) => (
              <label key={field.label}>
                {field.label}
                {field.multiline ? (
                  <textarea rows={2} value={values[i]} onChange={(e) => set(i, e.target.value)} />
                ) : (
                  <input type="text" value={values[i]} onChange={(e) => set(i, e.target.value)} />
                )}
              </label>
            ))}
          </div>
          <WorkActions>
            <button type="button" className="run-button" disabled={!filled} onClick={() => onSubmit(values)}>
              書けた
            </button>
            {!filled && <span className="sort-hint">全部の欄に書いてみよう</span>}
          </WorkActions>
        </>
      )}

      <FeedbackBox feedback={feedback} />
    </section>
  );
}
