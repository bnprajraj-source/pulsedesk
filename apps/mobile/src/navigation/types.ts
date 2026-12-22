// Navigation types for the whole app (auth stack → tabs → nested ticket stack).
import type { NavigatorScreenParams } from "@react-navigation/native";

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;
};

export type TicketsStackParamList = {
  TicketsList: undefined;
  TicketDetail: { ticketId: string };
  CreateTicket: undefined;
};

export type MainTabParamList = {
  Home: undefined;
  /** Nested stack: list → detail, plus the CreateTicket modal. */
  Tickets: NavigatorScreenParams<TicketsStackParamList>;
  /** Monitoring — hidden for EMPLOYEE. */
  Alerts: undefined;
  Notifications: undefined;
  Profile: undefined;
};

export type RootStackParamList = {
  Auth: NavigatorScreenParams<AuthStackParamList>;
  Main: NavigatorScreenParams<MainTabParamList>;
};

declare global {
  // Lets the untyped `useNavigation()` inside this app resolve against our root stack.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    // eslint-disable-next-line @typescript-eslint/no-empty-interface
    interface RootParamList extends RootStackParamList {}
  }
}
