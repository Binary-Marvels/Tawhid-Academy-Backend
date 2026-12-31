import { SUPPORT_EMAIL } from "../constants/brand";
const regularSession = ({
  username,
  time,
  teacherName,
  course,
  lesson,
  closeDay,
  userEmail,
}: {
  userEmail: string;
  username: string;
  time?: any;
  teacherName?: string;
  course?: string;
  lesson?: number;
  closeDay?: any;
}) => {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Regular Session</title>
  </head>
  <body
    style="
      font-family: 'Lora', serif;
      margin: 0;
      padding: 0;
     background-color: #f4f4f4 !important;
      -webkit-text-size-adjust: 100%;
    "
  >
    <table
      style="
        border-spacing: 0;
        border-collapse: collapse;
        width: 100%;
        max-width: 600px;
        margin: 0 auto;
        background-color: #ffffff !important;
      "
      role="presentation"
      width="100%"
      border="0"
      cellpadding="0"
      cellspacing="0"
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
            src="${process.env.BACKEND_BASEURL}/templateImage/email-regular.png"
            alt="Email Banner"
          />
        </td>
      </tr>
      <!-- Email Body -->
      <tr>
        <td style="padding: 20px">
          <h2
            style="
              font-weight: bold;
              color: #333333;
              font-size: clamp(14px, 2.5vw, 24px);
              margin-top: 0px;
              padding: 10px 0px 0;
            "
          >
            Asalaam Alaikum ${username}
          </h2>
          <p
            style="
              color: #333333;
              font-size: clamp(12px, 2vw, 16px);
              line-height: 1.6;
              margin: 0;
              padding: 10px 0px;
            "
          >
            We are very excited to get you started and below is your
            registration confirmation and schedule.
          </p>
          <p
            style="
              color: #333333;
              font-size: clamp(12px, 2vw, 16px);
              line-height: 1.6;
              margin: 0;
              padding: 10px 0px;
            "
          >
            Your classes start on <b>${closeDay?.day} ${closeDay?.time}</b> with
            <b>${teacherName}</b> according to the following schedule:
          </p>
          <table
            role="presentation"
            width="100%"
            border="0"
            cellpadding="0"
            cellspacing="0"
            style="
              color: #333333;
              font-size: clamp(12px, 2vw, 16px);
              line-height: 1.3;
              background-color: #def9ff;
              padding: 15px;
            "
          >
            <tr>
              <td style="padding: 3px 10px; color: #000">
                <strong>Plan and Syllabus:</strong>
              </td>
              <td style="padding: 3px 10px">${course || 'Mushaf'}</td>
            </tr>
          ${time
            .map(
              (t: any) => `
                <tr>
                  <td style="padding: 3px 10px; color: #000">
                    <strong>${t?.day}:</strong>
                  </td>
                  <td style="padding: 3px 10px">${t?.time}</td>
                </tr>
              `
            )
            .join('')}
            <tr>
              <td style="padding: 3px 10px; color: #000">
                <strong>No of lessons in a week:</strong>
              </td>
              <td style="padding: 3px 10px">${lesson}</td>
            </tr>
            <tr>
              <td style="padding: 3px 10px; color: #000">
                <strong>Academic Advisor:</strong>
              </td>
              <td style="padding: 3px 10px">${teacherName}</td>
            </tr>
          </table>
          <p
            style="
              padding: 10px 12px;
              color: #333333;
              font-size: clamp(12px, 2vw, 16px);
              line-height: 1.6;
            "
          >
            Thank You,
          </p>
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
                    src="${
                      process.env.BACKEND_BASEURL
                    }/templateImage/footerLogo.png"
                    style="max-width: 100%; height: 70px"
                  />
                </td>
                <td style="width: 45%; text-align: center">
                  <table style="width: 100%; border-collapse: collapse">
                    <tr>
                      <td style="padding: 5px 0; text-align: left">
                        <img
                          src="${
                            process.env.BACKEND_BASEURL
                          }/templateImage/phone-icon.png"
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
                          src="${
                            process.env.BACKEND_BASEURL
                          }/templateImage/whatsappIcon.png"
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
                          src="${
                            process.env.BACKEND_BASEURL
                          }/templateImage/whatsappIcon.png"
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
                            src="${
                              process.env.BACKEND_BASEURL
                            }/templateImage/email-icon.png"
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
                 href="${
                   process.env.FRONTEND_BASEURL
                 }/unsubscribe?email=${userEmail}"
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

export { regularSession };
