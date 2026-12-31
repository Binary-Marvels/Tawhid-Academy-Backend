import { SUPPORT_EMAIL } from "../constants/brand";
const wecomeTemplate = ({
  username,
  zoomlink,
  userEmail,
}: {
  userEmail: string;
  username: string;
  zoomlink?: string;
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
            src="${process.env.BACKEND_BASEURL}/templateImage/mainImage.png"
            alt="Email Banner"
          />
        </td>
      </tr>
      <!-- Email Body -->
      <tr>
        <td style="padding: 20px; padding-bottom: 10px">
          <h2 style="color: #333333; font-size: clamp(14px, 2.5vw, 24px)">
            Asalam Alaikum ${username}
          </h2>
          <p
            style="
              color: #333333;
              font-size: clamp(12px, 2vw, 16px);
              line-height: 1.6;
            "
          >
            Welcome to Tawhid Academy, ${username} <br />
            Thank you for signing up with Tawhid Academy. We wanted to reach out
            to welcome you & help you prepare for your upcoming demo Session. Tawhid
            Academy is an innovative and informative teaching platform that
            appropriately amplifies your subject learnings.
            <br />
            In order to prepare for the Assessment Class, you are required to
            download the Zoom video app.
          </p>
        </td>
      </tr>
      <tr>
        <td
          style="
            display: flex;
            justify-content: center;
            padding-left: 20px;
            padding-right: 20px;
            width: 100%;
          "
        >
          <a href="https://zoom.us/download" target="_blank">
            <button
              style="
                background-color: #2ba3dc;
                color: white;
                height: 36px;
                width: 168px;
                border-radius: 8px;
                border: none;
                border-bottom: 3px solid #1a6991;
              "
            >
              Download Zoom
            </button>
          </a>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 20px; padding-right: 20px">
          <h2 style="color: #333333; font-size: clamp(14px, 2.5vw, 24px)">
            What to expect:
          </h2>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 20px; padding-right: 20px">
          <table>
            <tr>
              <td>
                <h2 style="color: #333333; font-size: clamp(14px, 2.5vw, 24px)">
                  In the Demo Class?
                </h2>
                <p
                  style="
                    color: #333333;
                    font-size: clamp(12px, 2vw, 16px);
                    line-height: 1.6;
                  "
                >
                  You will be asked several questions from the teacher to assess
                  your level of general comprehension of subject knowledge that
                  is either Literature, Language or both.
                </p>
              </td>
              <td>
                <div style="width: 100%">
                  <img
                    src="${process.env.BACKEND_BASEURL}/templateImage/oneImage.png"
                    alt="Main Image"
                    style="max-width: 250px; height: 250px; object-fit: center"
                  />
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 20px; padding-right: 20px">
          <h2 style="color: #333333; font-size: clamp(14px, 2.5vw, 24px)">
            How long is a session?
          </h2>
          <p
            style="
              color: #333333;
              font-size: clamp(12px, 2vw, 16px);
              line-height: 1.6;
            "
          >
            30 minutes
          </p>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 20px; padding-right: 20px">
          <h2 style="color: #333333; font-size: clamp(14px, 2.5vw, 24px)">
            When and where?
          </h2>
          <p
            style="
              color: #333333;
              font-size: clamp(12px, 2vw, 16px);
              line-height: 1.6;
            "
          >
            You will receive another email with your evaluation details. All
            sessions will be conducted remotely online. You can participate
            using your desktop computer, laptop, etc.
          </p>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 20px; padding-right: 20px">
          <h2 style="color: #333333; font-size: clamp(14px, 2.5vw, 24px)">
            How the session will be conducted?
          </h2>
          <p
            style="
              color: #333333;
              font-size: clamp(12px, 2vw, 16px);
              line-height: 1.6;
            "
          >
            A video-calling software called ZOOM is used for all classes. Prior
            to the lessons, please make yourself familiar with ZOOM & ensure you
            have downloaded this software.
          </p>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 20px; padding-right: 20px">
          <table
            style="
              display: flex;
              justify-content: center;
              align-items: center;
              width: 100%;
              height: 250px;
            "
          >
            <tr>
              <td>
                <div style="width: 100%; height: 250px">
                  <img
                    src="${process.env.BACKEND_BASEURL}/templateImage/secondImage.png"
                    alt="Main Image"
                    style="width: 100%; height: 250px"
                  />
                </div>
              </td>
              <td
                style="
                  display: flex;
                  justify-content: center;
                  flex-direction: column;
                  padding-left: 20px;
                  padding-right: 20px;
                  max-width: 265px;
                  min-height: 250px;
                  background-color: #daeded;
                "
              >
                <p
                  style="
                    color: #333333;
                    font-size: clamp(12px, 2vw, 16px);
                    line-height: 1.6;
                  "
                >
                  <strong> Suggestions:</strong> <br />
                  <br />
                  It's best to use a hands-free headset so that you can talk to
                  the teacher. Please reserve a quiet space where you will not
                  be disturbed or interrupted during our session.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 20px; padding-right: 20px">
          <p
            style="
              color: #333333;
              font-size: clamp(12px, 2vw, 16px);
              line-height: 1.6;
            "
          >
            <strong>
              If you have any questions, our team will answer your queries. You
              can email us at.
            </strong>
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

export { wecomeTemplate };
