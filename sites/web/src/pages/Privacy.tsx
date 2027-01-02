import { DOCS_URL, SUPPORT_EMAIL, supportMail } from "../data/site";
import "../privacy-page/privacy.css";

// What the sites really store and send. Change this page (and its date) together with public/consent.js.
export default function Privacy() {
  const docsHost = DOCS_URL.replace(/^https:\/\//, "");
  return (
    <div className="frame privacy">
      <div className="page-head">
        <span className="eyebrow">Privacy</span>
        <h1>Privacy policy</h1>
        <p className="lede">
          What editorakit.dev and {docsHost} collect when you visit, and how to
          say no. Last updated <time dateTime="2027-01-02">2 January 2027</time>.
        </p>
      </div>

      <section aria-labelledby="who">
        <h2 id="who">Who runs these sites</h2>
        <p>
          The maintainer of Editora, an open-source project. For any privacy
          question or request, write to{" "}
          <a href={supportMail("Privacy")}>{SUPPORT_EMAIL}</a>.
        </p>
      </section>

      <section aria-labelledby="analytics">
        <h2 id="analytics">Google Analytics, only if you accept</h2>
        <p>
          We use Google Analytics to see which pages people use. It loads only
          after you choose Accept. It then sets cookies whose names start with{" "}
          <code>_ga</code> and sends Google the pages you visit, what you do on
          them (such as scrolling and following links), the site you came from,
          your browser and device type, and your approximate location.
        </p>
        <p>
          Google processes this data for us, and may do so outside your
          country. Read{" "}
          <a href="https://policies.google.com/technologies/partner-sites">
            how Google uses data from sites that use its services
          </a>
          .
        </p>
        <p>
          To change your mind, use &ldquo;Cookie settings&rdquo; at the bottom
          of the page. Choosing Decline stops Google Analytics
          and deletes its cookies. If your browser sends the Global Privacy
          Control signal, we treat it as a no and do not ask.
        </p>
      </section>

      <section aria-labelledby="cloudflare-analytics">
        <h2 id="cloudflare-analytics">Cloudflare Web Analytics</h2>
        <p>
          Both sites also use Cloudflare Web Analytics to count page views and
          measure how fast pages load. It runs on every visit and sets no
          cookies. It sends Cloudflare the page address, the site you came
          from, your browser and device type, your country and page load times.
        </p>
      </section>

      <section aria-labelledby="stored">
        <h2 id="stored">What is stored in your browser</h2>
        <ul>
          <li>
            <code>editora-analytics</code>: a cookie that remembers whether you
            accepted or declined, for 180 days.
          </li>
          <li>
            <code>_ga</code> and <code>_ga_&hellip;</code>: Google Analytics
            cookies, only if you accept, for up to two years.
          </li>
          <li>
            Advertising and consent cookies from Google and its ad vendors, on
            editorakit.dev only.
          </li>
          <li>
            Site preferences, such as the light or dark theme. They stay in your
            browser&apos;s own storage.
          </li>
          <li>
            Documents you write in the{" "}
            <a href="/markdown/">Markdown editor</a>. They stay in your
            browser&apos;s own storage until you delete them there or clear this
            site&apos;s data. We never receive them.
          </li>
        </ul>
      </section>

      <section aria-labelledby="ads">
        <h2 id="ads">Advertising</h2>
        <p>
          Some pages of editorakit.dev, such as the home page and the guides,
          use Google AdSense. They load Google&apos;s ads script and may show
          ads. The Markdown editor, the editor playground, the theme builder,
          the about, support and privacy pages and {docsHost} do not. Loading
          the script
          sends Google your IP address, your browser type and the page you are
          on.
        </p>
        <p>
          Google and other vendors use cookies to serve ads based on your
          visits to this and other sites, to limit how often you see an ad and
          to measure ads. In the European Economic Area, the UK and
          Switzerland, a message from Google asks for your consent and lists
          the vendors. To open it again, use &ldquo;Cookie settings&rdquo; on a
          page that has ads, such as the <a href="/">home page</a>.
        </p>
        <p>
          Anywhere, you can turn off personalised ads in{" "}
          <a href="https://adssettings.google.com">Google&apos;s ad settings</a>
          , or for many other vendors at{" "}
          <a href="https://www.aboutads.info">aboutads.info</a>. If your browser
          sends the Global Privacy Control signal, we ask Google for
          non-personalised ads only.
        </p>
      </section>

      <section aria-labelledby="hosting">
        <h2 id="hosting">Hosting and demos</h2>
        <p>
          Cloudflare hosts these sites. To deliver pages and block attacks, it
          processes technical data such as your IP address. See{" "}
          <a href="https://www.cloudflare.com/privacypolicy/">
            Cloudflare&apos;s privacy policy
          </a>
          .
        </p>
        <p>
          The editor demos run in your browser, and we do not collect what you
          type into them. An image or video you add by its web address loads
          from the site that hosts it.
        </p>
      </section>

      <section aria-labelledby="email">
        <h2 id="email">If you email us</h2>
        <p>
          We use your address and message to reply and to do any work you ask
          for. We do not sell them or add you to a mailing list.
        </p>
      </section>

      <section aria-labelledby="rights">
        <h2 id="rights">Your rights</h2>
        <p>
          Depending on where you live, you can ask for a copy of your personal
          data, or ask us to correct or delete it, and you can withdraw consent
          at any time. You can also complain to your local data protection
          authority.
        </p>
      </section>

      <section aria-labelledby="changes">
        <h2 id="changes">Changes</h2>
        <p>
          When this policy changes, we update this page and the date at the top.
        </p>
      </section>
    </div>
  );
}
