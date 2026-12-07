// block: A sign-in card: email and password, remember me, Google and GitHub, links to sign up and reset.
import * as React from 'react';
import { Box, Button, Card, Checkbox, Flex, Heading, Input, Separator, Text } from '@editora/ui-react';

const LINK: React.CSSProperties = { color: 'inherit', textDecoration: 'underline' };

export type LoginValues = { email: string; password: string; remember: boolean };
export type LoginProvider = 'google' | 'github';

export type LoginBlockProps = {
  onSubmit?: (values: LoginValues) => void | Promise<void>;
  onProvider?: (provider: LoginProvider) => void;
  /** Sign-in buttons for these providers, above the form. Pass [] to show none. */
  providers?: LoginProvider[];
  /** A message for the whole form, such as "That email and password do not match an account." */
  error?: string;
  /** Messages for single fields, shown under them: { email: '...' }. */
  errors?: Partial<Record<'email' | 'password', string>>;
  /** Where the "Create one" link goes. */
  signUpHref?: string;
  /** Where the "Forgot password?" link goes. Leave it out to hide the link. */
  resetHref?: string;
  /** Fills the email field, for a demo account for example. */
  defaultEmail?: string;
};

const PROVIDER_LABEL: Record<LoginProvider, string> = { google: 'Google', github: 'GitHub' };

/** A sign-in card: email and password, remember me, OAuth providers, links to sign up and reset. */
export function LoginBlock({
  onSubmit,
  onProvider,
  providers = ['google', 'github'],
  error,
  errors = {},
  signUpHref = '/sign-up',
  resetHref,
  defaultEmail,
}: LoginBlockProps) {
  const [pending, setPending] = React.useState(false);
  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    try {
      await onSubmit?.({ email: String(data.get('email') || ''), password: String(data.get('password') || ''), remember: data.get('remember') != null });
    } finally {
      setPending(false);
    }
  };
  return (
    <Box style={{ display: 'grid', placeItems: 'center', minHeight: '100%', padding: 16 }}>
      <Card style={{ width: '100%', maxWidth: 400 }}>
        <Card.Header>
          <Heading level={1} size="xl">Sign in</Heading>
          <Text variant="muted">Welcome back. Enter your details to continue.</Text>
        </Card.Header>
        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 14 }}>
          {providers.length ? (
            <>
              <Flex style={{ gap: 8 }}>
                {providers.map((provider) => (
                  <Button key={provider} type="button" variant="secondary" block style={{ flex: 1 }} onClick={() => onProvider?.(provider)}>
                    {PROVIDER_LABEL[provider]}
                  </Button>
                ))}
              </Flex>
              <Separator label="or" />
            </>
          ) : null}
          <Input name="email" type="email" label="Email" placeholder="you@example.com" required autoComplete="email" defaultValue={defaultEmail} error={errors.email} validation={errors.email ? 'error' : undefined} />
          <Input name="password" type="password" label="Password" required autoComplete="current-password" error={errors.password} validation={errors.password ? 'error' : undefined} />
          <Flex style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <Checkbox name="remember">Remember me</Checkbox>
            {resetHref ? <a href={resetHref} style={{ ...LINK, fontSize: 'var(--ui-font-size-sm, 13px)' }}>Forgot password?</a> : null}
          </Flex>
          {/* Always in the page, so screen readers announce a message when it appears. */}
          <div role="alert">{error ? <Text tone="danger">{error}</Text> : null}</div>
          <Button type="submit" block loading={pending}>Sign in</Button>
        </form>
        <Card.Footer>
          <Text variant="muted" size="sm">No account? <a href={signUpHref} style={LINK}>Create one</a></Text>
        </Card.Footer>
      </Card>
    </Box>
  );
}

export default LoginBlock;
