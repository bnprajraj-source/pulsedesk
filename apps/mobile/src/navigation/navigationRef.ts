// App-wide navigation ref so non-React code (notification taps) can navigate.
import { createNavigationContainerRef } from "@react-navigation/native";

import type { RootStackParamList } from "./types";

export const navigationRef = createNavigationContainerRef<RootStackParamList>();

/**
 * Map a backend notification `link` (`/tickets/:id`, `/incidents/:id`, `/monitoring`)
 * onto in-app routes. No-op until the container is ready.
 */
export function navigateFromLink(link: string): void {
  if (!navigationRef.isReady()) return;
  const [resource, id] = link.split("?")[0].split("/").filter(Boolean);

  if (resource === "tickets" && id) {
    navigationRef.navigate("Main", {
      screen: "Tickets",
      params: { screen: "TicketDetail", params: { ticketId: id } },
    });
  } else if (resource === "incidents") {
    navigationRef.navigate("Main", { screen: "Alerts" });
  } else if (resource === "monitoring" || resource === "alerts") {
    navigationRef.navigate("Main", { screen: "Alerts" });
  } else {
    navigationRef.navigate("Main", { screen: "Home" });
  }
}
