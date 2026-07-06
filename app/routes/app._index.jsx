import { redirect } from "react-router";

export const loader = async () => {
  return redirect("/app/queue");
};

export default function Index() {
  return null;
}