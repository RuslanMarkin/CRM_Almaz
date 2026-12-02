import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ROUTES } from "@/constants/routes";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { AppLayout } from "./components/AppLayout";
import Dashboard from "./pages/Dashboard";
import Counterparties from "./pages/Counterparties";
import CounterpartyDetail from "./pages/CounterpartyDetail";
import Contracts from "./pages/Contracts";
import Specifications from "./pages/Specifications";
import Waybills from "./pages/Waybills";
import AgroTradePrototype from "./pages/AgroTradePrototype";
import Login from "./pages/Login";
import RecycleBin from "./pages/RecycleBin";
import { useAuth } from "./_core/hooks/useAuth";

function Router() {
  return (
    <Switch>
      <Route path={ROUTES.HOME}>
        <AgroTradePrototype initialView="dashboard" />
      </Route>
      <Route path={ROUTES.DASHBOARD}>
        <AgroTradePrototype initialView="dashboard" />
      </Route>
      <Route path={ROUTES.TTN}>
        <AgroTradePrototype initialView="ttn" />
      </Route>
      <Route path={ROUTES.WAYBILLS}>
        <AgroTradePrototype initialView="ttn" />
      </Route>
      <Route path={ROUTES.CONTRACTS}>
        <AgroTradePrototype initialView="contracts" />
      </Route>
      <Route path={ROUTES.SPECIFICATIONS}>
        <AgroTradePrototype initialView="specifications" />
      </Route>

      <Route path={ROUTES.DEALS}>
        <AgroTradePrototype initialView="deals" />
      </Route>
      <Route path={ROUTES.COUNTERPARTIES}>
        <AgroTradePrototype initialView="contractors" />
      </Route>
      <Route path={ROUTES.CONTRACTORS}>
        <AgroTradePrototype initialView="contractors" />
      </Route>
      <Route path={ROUTES.COUNTERPARTY_DETAIL_PARAM}>
        {(params) => (
          <AgroTradePrototype initialView="contractors" initialCounterpartyId={parseInt(params.id, 10)} />
        )}
      </Route>
      <Route path={ROUTES.CONTRACTOR_DETAIL_PARAM}>
        {(params) => (
          <AgroTradePrototype initialView="contractors" initialCounterpartyId={parseInt(params.id, 10)} />
        )}
      </Route>
      <Route path={ROUTES.LEGACY_COUNTERPARTIES}>
        <AppLayout>
          <Counterparties />
        </AppLayout>
      </Route>
      <Route path={ROUTES.LEGACY_COUNTERPARTY_DETAIL}>
        <AppLayout>
          <CounterpartyDetail />
        </AppLayout>
      </Route>
      <Route path={ROUTES.LEGACY_CONTRACTS}>
        <AppLayout>
          <Contracts />
        </AppLayout>
      </Route>
      <Route path={ROUTES.LEGACY_SPECIFICATIONS}>
        <AppLayout>
          <Specifications />
        </AppLayout>
      </Route>
      <Route path={ROUTES.LEGACY_DASHBOARD}>
        <AppLayout>
          <Dashboard />
        </AppLayout>
      </Route>
      <Route path={ROUTES.LEGACY_WAYBILLS}>
        <AppLayout>
          <Waybills />
        </AppLayout>
      </Route>
      <Route path={ROUTES.RECYCLE_BIN}>
        <AppLayout>
          <RecycleBin />
        </AppLayout>
      </Route>
      <Route path={ROUTES.NOT_FOUND} component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  const { isAuthenticated, loading } = useAuth();

  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster />
          {loading ? <main className="min-h-screen bg-muted/30" /> : isAuthenticated ? (
            <Router />
          ) : <Login />}
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
