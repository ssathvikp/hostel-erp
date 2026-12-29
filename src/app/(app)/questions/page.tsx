import { redirect } from "next/navigation";

/** Questions are now conversations in the inbox; saved links still work. */
export default function QuestionsPage() {
  redirect("/inbox");
}
