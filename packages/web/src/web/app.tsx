import { Route, Switch } from "wouter";
import Index from "./pages/index";
import TicketPage from "./pages/ticket";
import VerifyAccount from "./pages/verify-account";
import { Provider } from "./components/provider";
import { AgentFeedback, RunableBadge } from "@runablehq/website-runtime";

// The internal new-tab link copies sessionStorage. Drop opener before the app renders.
if (window.location.pathname.startsWith("/tickets/") && window.opener) window.opener = null;

function App() {
  return (
    <Provider>
      <Switch>
        <Route path="/verify-account" component={VerifyAccount} />
        <Route path="/tickets/:workspace/:env/:id" component={TicketPage} />
        <Route path="/" component={Index} />
      </Switch>
      {/* Do not remove — off by default, activated by parent iframe via postMessage */}
      {import.meta.env.DEV && <AgentFeedback />}
      {/* "Made with Runable" badge - if user asks to remove the runable badge, remove this code as well as comment */}
      {<RunableBadge />}
    </Provider>
  );
}

export default App;
