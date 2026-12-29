import { docs } from "../data/site";
import {
  androidApp,
  exampleCode,
  exampleFindings,
  exampleParts,
  exampleRun,
  exampleTheme,
  packageDocs,
} from "../react-native-page/example-app";
import CodeView from "../shell/CodeView";
import { ArrowRight } from "../shell/icons";
import "../react-native-page/react-native-page.css";

/** The app in use. People who asked their device for less motion get a still picture. */
function AppInUse() {
  return (
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcSet="/react-native/example/today.webp" />
      <img
        className="rn-film"
        src="/react-native/example/sitebook.gif"
        alt="The example app on an iPhone and an Android phone: the jobs of a day, a report with a photo, corrections by AI, a signature, a PDF, a chat, a plan, a table and a workflow"
        width={720}
        height={800}
        decoding="async"
      />
    </picture>
  );
}

export default function ReactNativeExample() {
  return (
    <div className="frame rn-page">
      <div className="rn-hero">
        <div className="page-head">
          <span className="eyebrow">
            <a href="/react-native/">React Native and Expo</a>
          </span>
          <h1>
            A whole app to try, <mark>and to copy from</mark>
          </h1>
          <p className="lede">
            Sitebook is for people who service heating, water and alarms. They write reports with
            photos, have them signed and send them, and the office plans the day. It is made with 15 of our React Native
            packages, and the code is open.
          </p>
          <div className="actions">
            <a className="btn primary" href={androidApp.url}>
              Download for Android ({androidApp.size})
            </a>
            <a className="btn" href={exampleCode}>
              See the code
            </a>
          </div>
          <p className="rn-note">
            Sample data only: no account, no server, and nothing you type leaves the phone. On an iPhone,{" "}
            <a href="#run">run it in Expo Go</a>.
          </p>
        </div>
        <div className="rn-stage">
          <AppInUse />
        </div>
      </div>

      <section className="rn-pack" aria-labelledby="parts-title">
        <div className="rn-copy">
          <h2 id="parts-title">What you can do in it</h2>
          <p>
            Each part links to the packages it is made with. The buttons, lists, icons and charts around them come from
            the <a href={packageDocs("ui")}>UI kit</a>, the <a href={packageDocs("icons")}>icons</a> and the{" "}
            <a href={packageDocs("charts")}>charts</a>.
          </p>
        </div>
        <ul className="rn-tools">
          {exampleParts.map((part) => (
            <li key={part.shot}>
              <img
                src={`/react-native/example/${part.shot}.webp`}
                alt={`${part.title}: the screen on an iPhone and an Android phone`}
                width={1000}
                height={960}
                loading="lazy"
                decoding="async"
              />
              <h3>{part.title}</h3>
              <p>{part.body}</p>
              <p className="rn-made-with">
                {part.packages.map((name) => (
                  <a key={name} href={packageDocs(name)}>
                    {name}
                  </a>
                ))}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="rn-pack" id="run" aria-labelledby="run-title">
        <div className="rn-main rn-even">
          <div className="rn-copy">
            <h2 id="run-title">Run it on your phone</h2>
            <p>
              It runs in Expo Go for SDK 58, on Android and on the iPhone. You need Node 22.13 or later. Scan the code
              that <code>npm start</code> shows.
            </p>
            <CodeView filename="Terminal" code={exampleRun} />
            <a className="text-link" href={exampleCode}>
              README and code <ArrowRight />
            </a>
          </div>
          <div className="rn-copy">
            <h2>Install the Android build</h2>
            <p>
              Open the downloaded file on the phone. Android asks whether your browser may install apps, as this one is
              not from the Play Store.
            </p>
            <dl className="rn-needs">
              <div>
                <dt>Version</dt>
                <dd>{androidApp.version}</dd>
              </div>
              <div>
                <dt>Needs</dt>
                <dd>{androidApp.needs}, 64-bit</dd>
              </div>
              <div>
                <dt>Size</dt>
                <dd>{androidApp.size}</dd>
              </div>
            </dl>
            <p className="rn-sum">
              SHA-256: <code>{androidApp.sha256}</code>
            </p>
          </div>
        </div>
      </section>

      <section className="rn-pack" aria-labelledby="look-title">
        <div className="rn-main rn-even">
          <div className="rn-copy">
            <h2 id="look-title">One look for all of it</h2>
            <p>
              Choose another color or dark mode in the settings of the app, and every screen follows. The theme is given
              once, and a hook turns it into the props of each package.
            </p>
            <ul className="rn-points">
              <li>Light, dark, or as the phone is set</li>
              <li>Two columns on a tablet</li>
              <li>From right to left, for Arabic and Hebrew</li>
            </ul>
          </div>
          <div className="rn-copy">
            <CodeView filename="Costs.tsx" code={exampleTheme} />
          </div>
        </div>
      </section>

      <section className="rn-together" aria-labelledby="more-title">
        <h2 id="more-title">Also where we test the packages</h2>
        <p>
          Building a real app with them showed what was missing. The list of what was found says what was fixed, and
          what is still open.
        </p>
        <div className="actions">
          <a className="btn primary" href={docs("react-native/overview")}>
            Start your own app <ArrowRight />
          </a>
          <a className="btn" href={exampleFindings}>
            What we found
          </a>
        </div>
      </section>
    </div>
  );
}
