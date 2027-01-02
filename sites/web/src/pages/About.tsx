import { GITHUB_URL, NPM_URL, SUPPORT_EMAIL, docs, supportMail } from "../data/site";
import "../privacy-page/privacy.css";

export default function About() {
  return (
    <div className="frame privacy">
      <div className="page-head">
        <span className="eyebrow">About</span>
        <h1>About Editora</h1>
        <p className="lede">
          Editora is an open-source project: a rich text editor, a set of
          interface components and the tools around them, for people who build
          apps in which other people write.
        </p>
      </div>

      <section aria-labelledby="who">
        <h2 id="who">Who is behind it</h2>
        <p>
          Editora is built and looked after by one maintainer,{" "}
          <a href="https://github.com/ajaykr089">ajaykr089 on GitHub</a>, who
          also writes this site, its guides and the documentation. All the
          work is public: you can read <a href={GITHUB_URL}>the source code</a>,
          every change to it and{" "}
          <a href={`${GITHUB_URL}/issues`}>the open problems</a>.
        </p>
      </section>

      <section aria-labelledby="what">
        <h2 id="what">What you can use here</h2>
        <ul>
          <li>
            <a href="/markdown/">A Markdown editor</a> that runs in your browser,
            with no account. Your documents stay on your device.
          </li>
          <li>
            <a href="/themes/">A theme builder</a> that checks colour contrast
            and gives you plain CSS.
          </li>
          <li>
            <a href="/editor/">An editor playground</a> that shows the HTML
            while you type and the size of each set of plugins.
          </li>
          <li>
            <a href="/components/">A component gallery</a> and{" "}
            <a href="/blocks/">page sections</a> to copy into your project.
          </li>
          <li>
            <a href="/guides/">Guides</a> about rich text on the web, which are
            useful with any editor.
          </li>
        </ul>
      </section>

      <section aria-labelledby="money">
        <h2 id="money">What it costs, and how it is paid for</h2>
        <p>
          The packages are free under the MIT license, also in commercial
          products. The project is paid for by{" "}
          <a href="/support/#paid-help">paid help for teams</a>, sponsors and
          ads on some pages of this site. Ads do not decide what we write, and
          there are none in the documentation, in the tools or in the packages
          you install.
        </p>
      </section>

      <section aria-labelledby="corrections">
        <h2 id="corrections">How we check what we publish</h2>
        <p>
          Sizes and counts on this site are measured each time it is built.
          Test results in the guides name the browser version or the sample
          they came from. If something is wrong or out of date,{" "}
          <a href={`${GITHUB_URL}/issues/new/choose`}>open an issue</a> and we
          will test it again and correct it. Changes to the packages are listed
          in <a href={docs("whats-new")}>What&apos;s new</a>.
        </p>
      </section>

      <section aria-labelledby="contact">
        <h2 id="contact">Contact</h2>
        <ul>
          <li>
            Email: <a href={supportMail("Question")}>{SUPPORT_EMAIL}</a>
          </li>
          <li>
            Questions about using Editora:{" "}
            <a href={`${GITHUB_URL}/discussions/categories/q-a`}>
              GitHub Discussions
            </a>
          </li>
          <li>
            Bugs: <a href={`${GITHUB_URL}/issues`}>GitHub issues</a>
          </li>
          <li>
            Packages: <a href={NPM_URL}>npm</a>
          </li>
        </ul>
      </section>
    </div>
  );
}
