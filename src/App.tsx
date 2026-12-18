import { Authenticator } from "@aws-amplify/ui-react";
import { Home } from "./Home";

export function App({ backendReady }: { backendReady: boolean }) {
  return (
    <div className="page">
      <header className="masthead">
        <h1>Santa Sorted</h1>
        <p>Fair draws and private wishlists for your hostel.</p>
      </header>
      {backendReady ? (
        <Authenticator>{({ signOut }) => <Home onSignOut={() => signOut?.()} />}</Authenticator>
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
