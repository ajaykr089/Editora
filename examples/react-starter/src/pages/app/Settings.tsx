import { useState } from "react";
import { flushSync } from "react-dom";
import { Alert, Button, Card, Input, PasswordField, Switch } from "@editora/ui-react";
import { changePassword, MIN_PASSWORD, updateProfile } from "../../api/auth";
import { ApiError, resetSampleData, type FieldErrors } from "../../api/store";
import { useAuth } from "../../lib/auth-context";
import { focusFirstError } from "../../lib/form-errors";
import { usePageTitle } from "../../lib/page";

type Message = { tone: "success" | "danger"; text: string };

export function Settings() {
  usePageTitle("Settings");
  return (
    <>
      <header className="page-head">
        <h1>Settings</h1>
        <p className="muted">Your profile, your email notifications and your password.</p>
      </header>
      <ProfileForm />
      <PasswordForm />
      <SampleDataCard />
    </>
  );
}

function ProfileForm() {
  const { user, setUser } = useAuth();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<Message>();
  const [saving, setSaving] = useState(false);
  if (!user) return null;

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // The Editora fields are form controls, so FormData reads them like native inputs. A switch that is
    // off sends nothing, like a checkbox.
    const form = event.currentTarget;
    const data = new FormData(form);
    setSaving(true);
    setErrors({});
    setMessage(undefined);
    try {
      setUser(
        await updateProfile({
          name: String(data.get("name") ?? ""),
          notifyOrders: data.has("notifyOrders"),
          notifyProduct: data.has("notifyProduct"),
        }),
      );
      setMessage({ tone: "success", text: "Settings saved." });
    } catch (problem) {
      if (problem instanceof ApiError) {
        flushSync(() => setErrors(problem.fields));
        focusFirstError(form);
      }
      setMessage({ tone: "danger", text: problem instanceof Error ? problem.message : "Not saved. Try again." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="narrow-card">
      <h2 className="card-title">Profile</h2>
      <form className="stack" onSubmit={submit} noValidate>
        {message ? <Alert tone={message.tone} title={message.text} dismissible onClose={() => setMessage(undefined)} /> : null}
        <Input name="name" label="Name" required defaultValue={user.name} autoComplete="name" error={errors.name} validation={errors.name ? "error" : undefined} />
        <Input name="email" type="email" label="Email" defaultValue={user.email} readOnly description="Contact support to change the email you sign in with." />
        <fieldset className="switches">
          <legend>Email me about</legend>
          <Switch name="notifyOrders" value="yes" checked={user.notifyOrders} label="New and refunded orders" />
          <Switch name="notifyProduct" value="yes" checked={user.notifyProduct} label="Product news" />
        </fieldset>
        <div className="form-actions">
          <Button type="submit" loading={saving}>
            Save settings
          </Button>
        </div>
      </form>
    </Card>
  );
}

function PasswordForm() {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<Message>();
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setSaving(true);
    setErrors({});
    setMessage(undefined);
    try {
      await changePassword(String(data.get("current") ?? ""), String(data.get("next") ?? ""));
      form.reset();
      setMessage({ tone: "success", text: "Password changed." });
    } catch (problem) {
      if (problem instanceof ApiError) {
        flushSync(() => setErrors(problem.fields));
        focusFirstError(form);
      }
      setMessage({ tone: "danger", text: problem instanceof Error ? problem.message : "Not changed. Try again." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="narrow-card">
      <h2 className="card-title">Password</h2>
      <form className="stack" onSubmit={submit} noValidate>
        {message ? <Alert tone={message.tone} title={message.text} dismissible onClose={() => setMessage(undefined)} /> : null}
        <PasswordField
          name="current"
          label="Current password"
          autoComplete="current-password"
          required
          error={errors.current}
          validation={errors.current ? "error" : undefined}
        />
        <PasswordField
          name="next"
          label="New password"
          autoComplete="new-password"
          required
          minlength={MIN_PASSWORD}
          description={`At least ${MIN_PASSWORD} characters.`}
          showStrength
          error={errors.next}
          validation={errors.next ? "error" : undefined}
        />
        <div className="form-actions">
          <Button type="submit" loading={saving}>
            Change password
          </Button>
        </div>
      </form>
    </Card>
  );
}

function SampleDataCard() {
  return (
    <Card className="narrow-card">
      <h2 className="card-title">Sample data</h2>
      <p className="muted">
        This starter keeps its data in your browser. Put the sample orders, posts and accounts back as they were; you will
        be signed out.
      </p>
      <div className="form-actions">
        <Button
          variant="secondary"
          onClick={() => {
            resetSampleData();
            location.assign("/sign-in");
          }}
        >
          Reset the sample data
        </Button>
      </div>
    </Card>
  );
}
