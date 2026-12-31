import { SUPPORT_EMAIL } from "../../constants/brand";
const demoAssessmentSessionBookedEng = ({
  username,
  time,
  zoomlink,
  teacherName,
  userEmail,
}: {
  userEmail: string;
  username: string;
  teacherName?: string;
  time?: any;
  zoomlink?: string;
}) => {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Assessment Session Booked</title>
    <link
      href="https://fonts.googleapis.com/css2?family=Lora:wght@400;700&display=swap"
      rel="stylesheet"
    />
    <link
      href="https://fonts.googleapis.com/css2?family=Chewy&display=swap"
      rel="stylesheet"
    />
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
      style="
        background-color: #ffffff !important;
        width: 100%;
        max-width: 600px;
        margin: 0 auto;
        box-shadow: 0 0 10px rgba(0, 0, 0, 0.1);
      "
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
            src="${process.env.BACKEND_BASEURL}/templateImage/assessment_session_eng_banner.png"
            alt="Email Banner"
          />
        </td>
      </tr>
      <!-- Email Body -->
      <tr>
        <td style="padding-left: 20px; padding-right: 20px">
          <h2
            style="
              font-weight: bold;
              color: #333333;
              font-size: clamp(14px, 2.5vw, 24px);
              margin-top: 0px;
              padding: 10px 0px 0;
            "
          >
            Hello ${username},
          </h2>
          <p
            style="
              color: #333333;
              font-size: clamp(12px, 2vw, 16px);
              line-height: 1.6;
            "
          >
            Your teacher is inviting you to a scheduled learning session.
          </p>
          <div>
            <p
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
              "
            >
              <strong>Topic:</strong> Tawhid Academy Assessment with ${teacherName}
            </p>
            <p
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
              "
            >
              <strong>Time:</strong> ${time}
            </p>
          </div>
        </td>
      </tr>
      <!-- <tr>
        <td style="padding-left: 20px; padding-right: 20px">
          <p
            style="
              color: #333333;
              font-size: clamp(12px, 2vw, 16px);
              line-height: 1.6;
            "
          >
            Join from PC, Mac, Linux, iOS or Android by clicking on the Link:
          </p>
        </td>
      </tr> -->
      <tr>
        <td style="padding-left: 20px; padding-right: 20px">
          <table>
            <tr>
              <td>
                <table style="text-align: left; width: 100%">
                  <tr>
                    <td>
                      <p
                        style="
                          color: #333333;
                          font-size: clamp(12px, 2vw, 16px);
                          line-height: 1.3;
                        "
                      >
                        Join from PC, Mac, Linux, iOS or Android by clicking on
                        the Link:
                      </p>
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <p
                        style="
                          color: #333333;
                          font-size: clamp(12px, 2vw, 16px);
                          line-height: 1.3;
                        "
                      >
                        Please make sure you click on the link : <a
                          style="
                            color: #00bfa5;
                            text-decoration: underline;
                            word-break: break-word;
                          "
                          href="${zoomlink}"
                        >
                          ${zoomlink}
                        </a>
                      </p>
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <p
                        style="
                          color: #333333;
                          font-size: clamp(12px, 2vw, 16px);
                          line-height: 1.3;
                        "
                      >
                        Your teacher will be waiting for you.
                      </p>
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <p
                        style="
                          color: #333333;
                          font-size: clamp(12px, 2vw, 16px);
                          line-height: 1.3;
                        "
                      >
                        If you have any questions or would like to make changes
                        to your schedule, please contact us.
                        <br /><br />Thank You.
                      </p>
                    </td>
                  </tr>
                </table>
              </td>
              <td>
                <img
                  style="max-width: 250px; height: 100%"
                  src="${process.env.BACKEND_BASEURL}/templateImage/assessment_session_eng_link.png"
                  alt="link"
                />
              </td>
            </tr>
          </table>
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
  </body>
</html>

`;
};

export { demoAssessmentSessionBookedEng };
