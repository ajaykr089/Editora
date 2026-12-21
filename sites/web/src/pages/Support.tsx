import { GITHUB_URL, SUPPORT_EMAIL, docs, supportMail } from "../data/site";
import { ArrowRight, ArrowUpRight } from "../shell/icons";
import "../support-page/support.css";

// Free help stays on GitHub (questions in Discussions, bugs in issues), where answers help the next person too. The email is for work done for one team:
// each enquiry link fills in its own subject, so the inbox arrives sorted.
const paid = [
  {
    title: "Integration help",
    body: "Set up the editor or the UI kit in your React, Next.js, Vue or plain HTML app, with your plugins and your theme.",
    subject: "Integration help",
  },
  {
    title: "Migration",
    body: "Move from TinyMCE, CKEditor, Quill or Tiptap to Editora, including your stored content and custom buttons.",
    subject: "Migration",
  },
  {
    title: "Custom plugins and components",
    body: "A toolbar button, a content type, a component or a theme built to your spec, for your product.",
    subject: "Custom plugin or component",
  },
  {
    title: "Priority support",
    body: "A monthly plan: your questions answered first and your bugs fixed first, by email.",
    subject: "Priority support",
  },
];

export default function Support() {
  return (
    <div className="frame support">
      <div className="page-head">
        <span className="eyebrow">Support</span>
        <h1>Get help with Editora</h1>
        <p className="lede">
          Editora is free and MIT licensed, and so is help on GitHub. If your team needs someone to do the work, or
          to answer first, the maintainer takes on paid work too.
        </p>
      </div>

      <section className="support-section" aria-labelledby="free-help">
        <h2 id="free-help">Free help</h2>
        <ul className="support-grid">
          <li className="support-card">
            <h3>Questions</h3>
            <p>
              Ask in GitHub Discussions. Answers there are public, so they help the next person with the same
              question.
            </p>
            <a className="text-link" href={`${GITHUB_URL}/discussions/categories/q-a`}>
              Ask a question <ArrowUpRight className="ext" />
            </a>
          </li>
          <li className="support-card">
            <h3>Bugs</h3>
            <p>Open an issue on GitHub. A minimal example, such as an HTML snippet, gets the fastest fix.</p>
            <a className="text-link" href={`${GITHUB_URL}/issues/new/choose`}>
              Report a bug <ArrowUpRight className="ext" />
            </a>
          </li>
          <li className="support-card">
            <h3>The docs</h3>
            <p>Installation, every plugin and component, the API reference and guides for each framework.</p>
            <a className="text-link" href={docs("intro")}>
              Read the docs <ArrowUpRight className="ext" />
            </a>
          </li>
          <li className="support-card">
            <h3>Security problems</h3>
            <p>Please don&apos;t open a public issue. Report it privately through GitHub, and it is looked at first.</p>
            <a className="text-link" href={`${GITHUB_URL}/security/advisories/new`}>
              Report a vulnerability <ArrowUpRight className="ext" />
            </a>
          </li>
        </ul>
      </section>

      <section className="support-section" aria-labelledby="paid-help">
        <h2 id="paid-help">Paid help for your team</h2>
        <p className="support-intro">
          Tell us what you need and we reply within two working days with a plan and a price. Write to{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>, or pick one:
        </p>
        <ul className="support-grid">
          {paid.map((p) => (
            <li key={p.title} className="support-card">
              <h3>{p.title}</h3>
              <p>{p.body}</p>
              <a className="text-link" href={supportMail(p.subject)}>
                Email about {p.title.toLowerCase()} <ArrowRight />
              </a>
            </li>
          ))}
        </ul>
        <div className="support-note">
          <h3>What to put in your email</h3>
          <ul>
            <li>What you are building, and which framework it uses.</li>
            <li>What you need done, and by when.</li>
            <li>For a migration: which editor you use now, and roughly how much stored content you have.</li>
          </ul>
        </div>
      </section>

      <section className="support-section" aria-labelledby="business">
        <h2 id="business">Anything else</h2>
        <p className="support-intro">
          Sponsorship, partnerships and other business questions go to the same address.
        </p>
        <div className="actions">
          <a className="btn primary" href={supportMail("Question")}>
            Email {SUPPORT_EMAIL} <ArrowRight />
          </a>
        </div>
      </section>
    </div>
  );
}
