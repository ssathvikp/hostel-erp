import type { Metadata } from "next";

import { DraftNotice } from "@/components/shell/DraftNotice";
import { business, RESIDENT_NOTICE_VERSION } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy notice for residents" };

/**
 * What a hostel tells each resident about their data (DPDP Act 2023). Nobody
 * is asked to agree to it for now. Change RESIDENT_NOTICE_VERSION with the text.
 */
export default function ResidentNoticePage() {
  return (
    <>
      <h1>Privacy notice for residents</h1>
      <DraftNotice version={RESIDENT_NOTICE_VERSION} />
      <p>
        Your hostel uses Hostel ERP to manage your stay. The hostel decides what is collected and
        why, and is responsible for it. {business.legalName} runs the software and handles the data
        only for the hostel.
      </p>

      <h2>What the hostel keeps</h2>
      <ul>
        <li>Your name, phone numbers, email, gender, date of birth and permanent address.</li>
        <li>Your guardian&apos;s name and phone number, for emergencies.</li>
        <li>
          Your ID proof: its type, the last four characters and, if the hostel uploads one, a
          private copy. The full number is never stored.
        </li>
        <li>Your room, stay dates, fees and payments.</li>
        <li>
          If you pay by UPI: the payment&apos;s reference number and the screenshot you send. The
          hostel uses them to check that the money arrived. Hide anything else the screenshot shows,
          such as your balance.
        </li>
        <li>
          Complaints and messages you send, with any photos. Everyone working in the hostel office
          can read them. Messages you sent earlier to only the owner stay with the owner.
        </li>
        <li>
          If you turn on phone notifications: the address your browser gives for this phone. They
          travel through your browser&apos;s maker (Google, Apple, Mozilla or Microsoft), and never
          hold your name or an amount.
        </li>
        <li>The meals you eat, the night roll call and your visitors.</li>
      </ul>

      <h2>Why</h2>
      <ul>
        <li>To give you a bed, bill you, and send you reminders and receipts.</li>
        <li>To fix problems, plan food and keep the building safe.</li>
        <li>To meet the law, such as tax and tenant records.</li>
      </ul>
      <p>Your data is not sold or used for advertising.</p>

      <h2>How long</h2>
      <p>
        For your stay. Payment screenshots are deleted 90 days after the hostel has checked them.
        After you leave, you can ask the hostel to erase your personal details. Amounts, dates and
        invoice numbers are kept as tax law requires.
      </p>

      <h2>Your choices</h2>
      <p>
        You can ask the hostel office to show you, correct or erase your data. If you agreed to this
        notice earlier, you can withdraw your consent at any time: ask the hostel office.
        Withdrawing does not undo what was already done, and the hostel may still keep what the law
        requires. If the hostel does not help, write to {business.grievanceEmail}, or complain to
        the Data Protection Board of India.
      </p>
    </>
  );
}
