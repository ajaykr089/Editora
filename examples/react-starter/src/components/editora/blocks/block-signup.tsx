// block: A sign-up card: name, email and password with a strength hint, terms, and a link to sign in.
import * as React from 'react';
import { Box, Button, Card, Checkbox, Heading, Input, Text } from '@editora/ui-react';

const LINK: React.CSSProperties = { color: 'inherit', textDecoration: 'underline' };

export type SignupValues = { name: string; email: string; password: string; terms: boolean };

export type SignupBlockProps = {
  onSubmit?: (values: SignupValues) => void | Promise<void>;
  /** A message for the whole form. */
  error?: string;
  /** Messages for single fields, shown under them: { email: 'There is already an account with this email.' }. */
  errors?: Partial<Record<'name' | 'email' | 'password' | 'terms', string>>;
  /** The shortest password the form accepts. */
  minLength?: number;
  /** Where the "Sign in" link goes. */
  signInHref?: string;
  termsHref?: string;
  privacyHref?: string;
};

function strength(password: string, minLength: number): { label: string; tone: 'danger' | 'warning' | 'success' } {
  if (password.length < minLength) return { label: `Use at least ${minLength} characters`, tone: 'danger' };
  const variety = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((rule) => rule.test(password)).length;
  if (variety >= 3 || password.length >= minLength + 6) return { label: 'Strong password', tone: 'success' };
  return { label: 'Could be stronger: make it longer, or mix in numbers and symbols', tone: 'warning' };
}

/** A sign-up card with a live password strength hint and a terms checkbox. */
export function SignupBlock({ onSubmit, error, errors = {}, minLength = 10, signInHref = '/sign-in', termsHref = '/terms', privacyHref = '/privacy' }: SignupBlockProps) {
  const [pending, setPending] = React.useState(false);
  const [password, setPassword] = React.useState('');
  const hint = password ? strength(password, minLength) : null;
  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    try {
      await onSubmit?.({
        name: String(data.get('name') || ''),
        email: String(data.get('email') || ''),
        password: String(data.get('password') || ''),
        terms: data.get('terms') != null,
      });
    } finally {
      setPending(false);
    }
  };
  const invalid = (field: keyof NonNullable<SignupBlockProps['errors']>) => (errors[field] ? 'error' : undefined);
  return (
    <Box style={{ display: 'grid', placeItems: 'center', minHeight: '100%', padding: 16 }}>
      <Card style={{ width: '100%', maxWidth: 420 }}>
        <Card.Header>
          <Heading level={1} size="xl">Create your account</Heading>
          <Text variant="muted">Free for 14 days. No card needed.</Text>
        </Card.Header>
        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 14 }}>
          <Input name="name" label="Full name" required autoComplete="name" error={errors.name} validation={invalid('name')} />
          <Input name="email" type="email" label="Work email" required autoComplete="email" error={errors.email} validation={invalid('email')} />
          <div style={{ display: 'grid', gap: 4 }}>
            <Input
              name="password"
              type="password"
              label="Password"
              required
              minlength={minLength}
              autoComplete="new-password"
              error={errors.password}
              validation={invalid('password')}
              onInput={(value: string) => setPassword(value)}
            />
            {/* Always in the page, so screen readers announce the hint as it changes. */}
            <div aria-live="polite">{hint ? <Text size="sm" tone={hint.tone}>{hint.label}</Text> : null}</div>
          </div>
          <div style={{ display: 'grid', gap: 4 }}>
            <Checkbox name="terms" required invalid={Boolean(errors.terms)}>I agree to the terms and privacy policy</Checkbox>
            {errors.terms ? <Text size="sm" tone="danger">{errors.terms}</Text> : null}
            <Text size="sm" variant="muted">Read the <a href={termsHref} style={LINK}>terms</a> and the <a href={privacyHref} style={LINK}>privacy policy</a>.</Text>
          </div>
          <div role="alert">{error ? <Text tone="danger">{error}</Text> : null}</div>
          <Button type="submit" block loading={pending}>Create account</Button>
        </form>
        <Card.Footer>
          <Text variant="muted" size="sm">Already have an account? <a href={signInHref} style={LINK}>Sign in</a></Text>
        </Card.Footer>
      </Card>
    </Box>
  );
}

export default SignupBlock;
