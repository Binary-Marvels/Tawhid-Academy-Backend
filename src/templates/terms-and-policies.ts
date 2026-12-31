import { INVOICES_EMAIL, SUPPORT_EMAIL } from "../constants/brand";
const TermsAndPolicies = ({
  username,
  userEmail,
}: {
  userEmail: string;
  username: string;
}) => {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Email Template</title>
    <link
      href="https://fonts.googleapis.com/css2?family=Chewy&display=swap"
      rel="stylesheet"
    />
    <link
      href="https://fonts.googleapis.com/css2?family=Lora:wght@400;700&display=swap"
      rel="stylesheet"
    />
    <style>
      .content p {
        color: #333333;
        font-size: clamp(12px, 2vw, 16px);
        line-height: 1.6;
      }

      .content li {
        color: #333333;
        font-size: clamp(12px, 2vw, 16px);
        line-height: 1.6;
      }
    </style>
  </head>
  <body
    style="
      font-family: 'Lora', serif;
      margin: 0;
      padding: 0;
      background-color: #f4f4f4 !important;
    "
  >
    <table
      role="presentation"
      width="100%"
      border="0"
      cellpadding="0"
      cellspacing="0"
      style="max-width: 600px; margin: 0 auto; background-color: #ffffff !important"
    >
      <!-- Email header -->
      <tr>
        <td>
          <img
            style="
              width: 100%;
              height: auto;
              display: block;
              border: 0;
              line-height: 0;
              text-decoration: none;
            "
            src="${process.env.BACKEND_BASEURL}/templateImage/Policies_and_Terms.png"
            alt="Email Banner"
          />
        </td>
      </tr>
      <!-- Email Body -->
      <tr>
        <td style="padding-left: 25px; padding-right: 25px">
          <h2 style="color: #333333; font-size: clamp(14px, 2.5vw, 24px)">
            Asalam Alaikum ${username},
          </h2>
          <p
            style="
              color: #333333;
              font-size: clamp(12px, 2vw, 16px);
              line-height: 1.6;
              font-weight: 400;
            "
          >
            Welcome to Tawhid Academy! <br />Important policies and procedures
            related to class cancellation, re-schedule & payment of fees.
          </p>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 25px; padding-right: 25px">
          <h2 style="color: #333333; font-size: clamp(14px, 2.5vw, 24px)">
            Fees
          </h2>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 25px; padding-right: 25px">
          <ul>
            <li
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
                padding-bottom: 15px;
              "
            >
              The subscription fee is to be paid in advance before the sessions
              start and recurring monthly from the date of the first session.
            </li>
            <li
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
                padding-bottom: 15px;
              "
            >
              Fees must be paid in full; it cannot be paid in installments.
            </li>
            <li
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
                padding-bottom: 15px;
              "
            >
              Your timely payment is crucial for maintaining affordable rates
              for everyone. Kindly submit your fee on time.
            </li>
            <li
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
                padding-bottom: 15px;
              "
            >
              The fee cannot be refunded if the sessions have commenced.
            </li>
            <li
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
                padding-bottom: 15px;
              "
            >
              If you are unable to make payments due to financial hardship,
              please contact us on ${INVOICES_EMAIL}
            </li>
            <li
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
                padding-bottom: 15px;
              "
            >
              Tawhid Academy maintains a fund for sponsoring students who are
              going through financial hardship and depending on your
              circumstances, funds can be allocated towards your fees.
            </li>
          </ul>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 25px; padding-right: 25px">
          <h2 style="color: #333333; font-size: clamp(14px, 2.5vw, 24px)">
            Class Cancellation or reschedule
          </h2>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 25px; padding-right: 25px">
          <ul>
            <li
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
                padding-bottom: 15px;
              "
            >
              Any sessions missed by the student can be covered up later. Please
              contact support to arrange your coverup sessions.
            </li>
            <li
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
                padding-bottom: 15px;
              "
            >
              Any sessions missed during the month will be carried forward to
              next month. The missed sessions cannot be adjusted in the
              subscription in the form of discount.
            </li>
            <li
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
                padding-bottom: 15px;
              "
            >
              Any change in session must be informed at least 2 hours prior to
              the session. Coverup will not be provided if notification is given
              afterwards.
            </li>
          </ul>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 25px; padding-right: 25px">
          <h2 style="color: #333333; font-size: clamp(14px, 2.5vw, 24px)">
            Late Joining
          </h2>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 25px; padding-right: 25px">
          <ul>
            <li
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
                padding-bottom: 15px;
              "
            >
              If the teacher has joined the session 10 minutes late, the student
              is eligible to take an additional coverup session without any
              cost. If it is less than 10 mins, the teacher will compensate for
              the missed minutes at the end of the session or in the next
              session.
            </li>
            <li
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
                padding-bottom: 15px;
              "
            >
              If the student has joined late, they may not be eligible for extra
              minutes.
            </li>
          </ul>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 25px; padding-right: 25px">
          <h2 style="color: #333333; font-size: clamp(14px, 2.5vw, 24px)">
            Session Recording
          </h2>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 25px; padding-right: 25px">
          <ul>
            <li
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
                padding-bottom: 15px;
              "
            >
              We record lessons to maintain high quality standards, compliance &
              to be observant of teaching methodologies. We are always up to
              date with security protocols & ensure to make the students online
              learning hosted in a safe & secure environment.
            </li>
            <li
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
                padding-bottom: 15px;
              "
            >
              Every student’s online security is paramount for us.
            </li>
            <li
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
                padding-bottom: 15px;
              "
            >
              All our zoom meeting links use encrypted passwords that are
              embedded in the lesson link provided
            </li>
            <li
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
                padding-bottom: 15px;
              "
            >
              The online tutors will lock the sessions once a student enters,
              making live learning classes safer and secure. We constantly
              monitor our teacher's performance by using recordings for a range
              of metrics to enable us to improve the quality of our teaching
              experience and to deliver a tailored learning experience for our
              students.
            </li>
          </ul>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 25px; padding-right: 25px">
          <h2 style="color: #333333; font-size: clamp(14px, 2.5vw, 24px)">
            Teacher Absence Policy:
          </h2>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 25px; padding-right: 25px">
          <ul>
            <li
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
                padding-bottom: 15px;
              "
            >
              In rare circumstances, a teacher might not be able to conduct a
              class (mitigating circumstances) in such cases, Support team will
              contact you to schedule a makeup lesson with a substitute teacher.
            </li>
          </ul>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 25px; padding-right: 25px">
          <h2 style="color: #333333; font-size: clamp(14px, 2.5vw, 24px)">
            Non-circumvention
          </h2>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 25px; padding-right: 25px">
          <ul>
            <li
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
                padding-bottom: 15px;
              "
            >
              Students and parents must not bypass the Platform by contacting
              their Tutor directly to arrange lessons through other methods
              (such as by phone, chat, other video platforms, or in person)
              during their registration period. Students should also refuse any
              such suggestions from the Tutor.
            </li>
          </ul>
        </td>
      </tr>
    <!-- Footer -->
        <tr>
          <td style="padding: 5px">
            <table style="width: 100%; border-collapse: collapse">
              <tr>
                <td style="width: 5%"></td>
                <td style="width: 45%; text-align: center">
                  <img
                    src="${process.env.BACKEND_BASEURL}/templateImage/footerLogo.png"
                    style="max-width: 100%; height: 70px"
                  />
                </td>
                <td style="width: 45%; text-align: center">
                  <table style="width: 100%; border-collapse: collapse">
                    <tr>
                      <td style="padding: 5px 0; text-align: left">
                        <img
                          src="${process.env.BACKEND_BASEURL}/templateImage/phone-icon.png"
                          style="
                            height: 15px;
                            width: 15px;
                            vertical-align: middle;
                          "
                        />
                        <a
                          href="tel:447480786660"
                          style="
                            text-decoration: none;
                            color: #1a6991;
                            font-size: clamp(12px, 2vw, 14px);
                          "
                          >+44-7480786660</a
                        >
                      </td>
                    </tr>
                    <tr>
                      <td style="padding: 5px 0; text-align: left">
                        <img
                          src="${process.env.BACKEND_BASEURL}/templateImage/whatsappIcon.png"
                          style="
                            height: 15px;
                            width: 15px;
                            vertical-align: middle;
                          "
                        />
                        <a
                          href="https://wa.me/447957373794"
                          style="
                            text-decoration: none;
                            color: #1a6991;
                            font-size: clamp(12px, 2vw, 14px);
                          "
                          >+44-7957373794</a
                        >
                      </td>
                    </tr>
                    <tr>
                      <td style="padding: 5px 0; text-align: left">
                        <img
                          src="${process.env.BACKEND_BASEURL}/templateImage/whatsappIcon.png"
                          style="
                            height: 15px;
                            width: 15px;
                            vertical-align: middle;
                          "
                        />
                        <a
                          href="https://wa.me/447568003947"
                          style="
                            text-decoration: none;
                            color: #1a6991;
                            font-size: clamp(12px, 2vw, 14px);
                          "
                          >+44-7568003947</a
                        >
                      </td>
                    </tr>
                    <tr>
                      <td style="padding: 5px 0; text-align: left">
                        <div style="display: flex">
                          <img
                            src="${process.env.BACKEND_BASEURL}/templateImage/email-icon.png"
                            style="
                              height: 15px;
                              width: 15px;
                              vertical-align: middle;
                            "
                          />
                          <a
                            href="mailto:${SUPPORT_EMAIL}"
                            style="
                              text-decoration: none;
                              color: #1a6991;
                              padding-left: 7px;
                              font-size: clamp(12px, 2vw, 14px);
                            "
                            >${SUPPORT_EMAIL}</a
                          >
                        </div>
                      </td>
                    </tr>
                  </table>
                </td>
                <td style="width: 5%"></td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding: 5px; text-align: center">
            <h1
              style="
                font-family: 'Chewy', cursive;
                font-size: 24px;
                margin-bottom: 0px;
              "
            >
              "Together we can achieve more"
            </h1>
          </td>
        </tr>
        <tr>
          <td style="padding-bottom: 15px; text-align: center">
            <div
              style="
                font-size: 16px;
                font-style: italic;
                font-weight: normal;
                color: blue;
              "
            >
             <a
                 href="${process.env.FRONTEND_BASEURL}/unsubscribe?email=${userEmail}"
                target="_blank"
                id="subscribe-link"
                style="
                  border: none;
                  background: none;
                  padding: 0;
                  cursor: pointer;
                  font-size: 14px;
                  font-style: italic;
                  color: blue;
                "
              >
                Unsubscribe
              </a>
              |
              <a
                href="${process.env.FRONTEND_BASEURL}/terms-policies"
                target="_blank"
                style="color: blue; font-size: 14px"
                >Terms & Policies</a
              >
            </div>
          </td>
        </tr>
      </table>
    </div>
  </body>
</html>
`;
};

export { TermsAndPolicies };
