import React, { useEffect, useState } from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";

import { AuthProvider, useAuth } from "./src/context/AuthContext";
import { ToastProvider } from "./src/context/ToastContext";
import { NotificationsProvider, useNotifications } from "./src/hooks/useNotifications";
import { configurePushNotifications, registerNotificationTapHandler } from "./src/services/push";
import { useSocketConnection } from "./src/hooks/useSocket";
import { getAccessToken } from "./src/services/supabase";
import { navigationRef } from "./src/navigation/navigationRef";
import type { AuthStackParamList, MainTabParamList, RootStackParamList, TicketsStackParamList } from "./src/navigation/types";
import { LoginScreen } from "./src/screens/auth/LoginScreen";
import { RegisterScreen } from "./src/screens/auth/RegisterScreen";
import { ForgotPasswordScreen } from "./src/screens/auth/ForgotPasswordScreen";
import { HomeScreen } from "./src/screens/HomeScreen";
import { TicketsScreen } from "./src/screens/tickets/TicketsScreen";
import { TicketDetailScreen } from "./src/screens/tickets/TicketDetailScreen";
import { CreateTicketScreen } from "./src/screens/tickets/CreateTicketScreen";
import { AlertsScreen } from "./src/screens/AlertsScreen";
import { NotificationsScreen } from "./src/screens/NotificationsScreen";
import { ProfileScreen } from "./src/screens/ProfileScreen";
import { colors } from "./src/theme";

const RootStack = createNativeStackNavigator<RootStackParamList>();
const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const MainTabs = createBottomTabNavigator<MainTabParamList>();
const TicketsStack = createNativeStackNavigator<TicketsStackParamList>();

function AuthNavigator() {
  return (
    <AuthStack.Navigator screenOptions={{ headerShown: false }}>
      <AuthStack.Screen name="Login" component={LoginScreen} />
      <AuthStack.Screen name="Register" component={RegisterScreen} />
      <AuthStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
    </AuthStack.Navigator>
  );
}

function TicketsNavigator() {
  return (
    <TicketsStack.Navigator screenOptions={{ headerShown: false }}>
      <TicketsStack.Screen name="TicketsList" component={TicketsScreen} />
      <TicketsStack.Screen name="TicketDetail" component={TicketDetailScreen} />
      <TicketsStack.Screen name="CreateTicket" component={CreateTicketScreen} />
    </TicketsStack.Navigator>
  );
}

function MainNavigator() {
  const { role } = useAuth();
  const { unreadCount } = useNotifications();
  return (
    <MainTabs.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { height: 64, paddingBottom: 8, paddingTop: 6, borderTopColor: colors.line },
        tabBarIcon: ({ color, size }) => {
          const icons: Record<keyof MainTabParamList, React.ComponentProps<typeof Ionicons>["name"]> = {
            Home: "home-outline",
            Tickets: "ticket-outline",
            Alerts: "warning-outline",
            Notifications: "notifications-outline",
            Profile: "person-outline",
          };
          return <Ionicons name={icons[route.name]} size={size} color={color} />;
        },
      })}
    >
      <MainTabs.Screen name="Home" component={HomeScreen} />
      <MainTabs.Screen name="Tickets" component={TicketsNavigator} />
      {role && role !== "EMPLOYEE" ? <MainTabs.Screen name="Alerts" component={AlertsScreen} /> : null}
      <MainTabs.Screen
        name="Notifications"
        component={NotificationsScreen}
        options={{ tabBarBadge: unreadCount > 0 ? unreadCount : undefined }}
      />
      <MainTabs.Screen name="Profile" component={ProfileScreen} />
    </MainTabs.Navigator>
  );
}

function AppContent() {
  const { session, loading } = useAuth();
  const [accessToken, setAccessToken] = useState<string | null>(null);
  useEffect(() => {
    if (!session) {
      setAccessToken(null);
      return;
    }
    void getAccessToken().then(setAccessToken);
  }, [session]);
  useSocketConnection(accessToken);
  if (loading) return null;
  return (
    <RootStack.Navigator id="PulseDesk" screenOptions={{ headerShown: false }}>
      {session ? (
        <RootStack.Screen name="Main" component={MainNavigator} />
      ) : (
        <RootStack.Screen name="Auth" component={AuthNavigator} />
      )}
    </RootStack.Navigator>
  );
}

export default function App() {
  useEffect(() => {
    void configurePushNotifications();
    return registerNotificationTapHandler();
  }, []);
  return (
    <SafeAreaProvider>
      <ToastProvider>
        <AuthProvider>
          <NotificationsProvider>
            <NavigationContainer ref={navigationRef}>
              <StatusBar style="dark" />
              <AppContent />
            </NavigationContainer>
          </NotificationsProvider>
        </AuthProvider>
      </ToastProvider>
    </SafeAreaProvider>
  );
}
