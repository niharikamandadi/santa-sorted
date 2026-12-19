import { Authenticator } from "@aws-amplify/ui-react";
import { GroupPage } from "./GroupPage";
import { Home } from "./Home";
import { JoinPage } from "./JoinPage";
import { useRoute } from "./useRoute";

export function App({ backendReady }: { backendReady: boolean }) {
  return (
    <div className="page">
      <header className="masthead">
        <h1>Santa Sorted</h1>
        <p>Fair draws and private wishlists for your hostel.</p>
      </header>
      {backendReady ? (
        <Authenticator components={{ Header: LoginHint }}>
          {({ signOut }) => <Pages onSignOut={() => signOut?.()} />}
        </Authenticator>
      ) : (
        <main className="card">
          <h2>Backend not connected yet</h2>
          <p>
            Login and groups will work once the AWS backend is deployed and{" "}
            <code>amplify_outputs.json</code> exists.
          </p>
        </main>
      )}
    </div>
  );
}

function LoginHint() {
  const route = useRoute();
  if (route.page !== "join") return null;
  return <p className="hint">You've been invited to a Secret Santa. Sign in or create an account to join.</p>;
}

export function Pages({ onSignOut }: { onSignOut: () => void }) {
  const route = useRoute();
  // The keys give each group or invite a fresh page, with nothing left over from the last one.
  return (
    <main>
      {route.page === "home" && <Home />}
      {route.page === "join" && <JoinPage key={route.code} code={route.code} />}
      {route.page === "group" && <GroupPage key={route.id} id={route.id} />}
      <button type="button" className="link" onClick={onSignOut}>Sign out</button>
    </main>
  );
}
