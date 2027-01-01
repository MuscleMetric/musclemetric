import React from "react";
import { useAuth } from "@/lib/authContext";
import MyCoach from "@/features/myCoach/MyCoach";

export default function MyCoachRoute() {
  const userId = useAuth().session?.user.id;
  return userId ? <MyCoach key={userId} /> : null;
}
