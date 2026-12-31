import { SUPPORT_EMAIL } from "../constants/brand";
const ZoomLoginDetail = ({
  username,
  zoomPassword,
  zoomEmail,
  userEmail,
}: {
  userEmail: string;
  username: string;
  zoomPassword?: string;
  zoomEmail?: string;
}) => {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Login Details</title>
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
        max-width: 585px;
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
              height: 100%;
              display: block;
              border: 0;
              line-height: 0;
              text-decoration: none;
            "
            src="${process.env.BACKEND_BASEURL}/templateImage/loginDetails.png"
            alt="Login Details"
          />
        </td>
      </tr>
      <!-- Email Body -->
      <tr>
        <td style="padding-left: 20px; padding-right: 20px">
          <h2
            style="
              color: #333333;
              font-size: clamp(14px, 2.5vw, 24px);
              margin-top: 0px;
            "
          >
            Asalam Alaikum <span class="student-name">${username}</span>,
          </h2>
          <p
            style="
              color: #333333;
              font-size: clamp(12px, 2vw, 16px);
              line-height: 1.6;
            "
          >
            Here are your Login Details to access Zoom account:
          </p>
          <div>
            <p
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
              "
            >
              <strong>Email:</strong
              ><span href="#" style="color: #00bfa5"> ${zoomEmail}</span>
            </p>
            <p
              style="
                color: #333333;
                font-size: clamp(12px, 2vw, 16px);
                line-height: 1.6;
              "
            >
              <strong>Password:</strong>
              <span href="#" style="color: #00bfa5">${zoomPassword}</span>
            </p>
          </div>
        </td>
      </tr>
      <tr>
        <td style="padding-left: 15px; padding-right: 20px">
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
                          line-height: 1.6;
                          margin-top: 0;
                        "
                      >
                        For you regular classes, teacher will call you on
                        zoom.<br />Please make sure you are logged into Zoom
                        Account prior to the scheduled class.<br />
                        you can also contact support team using their contact as
                        shown below.
                      </p>
                    </td>
                  </tr>
                </table>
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
    </div>
  </body>
</html>
`;
};

export { ZoomLoginDetail };
