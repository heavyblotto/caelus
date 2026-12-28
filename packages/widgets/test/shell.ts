/**
 * What every instrument's markup has to hold, whatever it calculates. Used by
 * the instruments' own tests on the page as a server renders it.
 */
export function shellProblems(html: string, want: { title: string; question: string; answer: string }): string[] {
  const out: string[] = [];
  const need = (cond: boolean, what: string): void => { if (!cond) out.push(what); };
  const plain = html.replace(/&#x27;/g, "'");
  need(plain.includes(`<h1>${want.title}</h1>`) && (html.match(/<h1/g) ?? []).length === 1, "one title");
  need(plain.includes(want.question), "its question");
  need(plain.includes(`<h2 class="tool__answer">${want.answer}</h2>`), `the answer: ${want.answer}`);
  need(html.indexOf("tool__answer") < html.indexOf("data-figure") && html.indexOf("data-figure") < html.indexOf("tool__details"),
    "the answer, then the figure, then the details");
  const levels = [...html.matchAll(/<h([1-6])/g)].map((m) => Number(m[1]));
  need(levels.every((l, i) => i === 0 || l <= levels[i - 1] + 1), `headings in order (${levels.join("")})`);
  for (const h of ["Inputs", "Code", "How it works", "Accuracy", "Limits", "Related"]) need(new RegExp(`<h2[^>]*>${h}</h2>`).test(html), `the heading ${h}`);
  need((html.match(/aria-pressed="true"[^>]*>[^<]*<\/button>/g) ?? []).length >= 1, "a chosen example");
  const ids = new Set([...html.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]));
  for (const [, id] of html.matchAll(/<label for="([^"]*)"/g)) need(ids.has(id), `a control for the label ${id}`);
  need(!/style="[^"]*(gradient|shadow|radius)/.test(html), "no inline decoration");
  need(!/\u2014|\bI-0\d\b|class="tile/.test(html), "no em dash, instrument number, or old tile");
  need(!/\d\.\d{7,}/.test(html.replace(/<(pre|svg)(?=[ >])(?:(?!<\/\1>)[\s\S])*?(?:<\/pre>|astrological chart wheel[\s\S]*?<\/svg>)/g, "").replace(/ d="[^"]*"/g, "")), "no long decimals, which print differently on two machines");
  return out;
}
