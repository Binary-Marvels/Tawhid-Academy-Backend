import { SUPPORT_EMAIL } from "../../constants/brand";
const technologyChecklistEng = ({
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
    <title>Are you Prepared?</title>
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
    <div style="margin: 0 auto; width: 100%; max-width: 600px">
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
          overflow: hidden;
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
              src="${process.env.BACKEND_BASEURL}/templateImage/tech_checklist_eng_banner.png"
              alt="Email Banner"
            />
          </td>
        </tr>
        <!-- Email Body -->
        <tr>
          <td style="padding-left: 30px; padding-right: 30px">
            <div>
              <h2 style="color: #333333; font-size: clamp(14px, 2.5vw, 24px)">
                Hello ${username},
              </h2>
            </div>
            <div>
              <p
                style="
                  color: #333333;
                  font-size: clamp(12px, 2vw, 16px);
                  line-height: 1.6;
                "
              >
                E-learning is a very effective means to study the English
                Lessons. But like any other learning environment, it requires
                preparation and cooperation to maximize the benefit and to avoid
                wasting valuable lesson time. We therefore require all students
                to have the following items ready before each class:
              </p>
            </div>
          </td>
        </tr>
        <tr>
          <td style="padding-left: 30px; padding-right: 30px">
            <table>
              <tr style="padding-top: 5px; padding-bottom: 5px">
                <td>
                  <img
                    src="${process.env.BACKEND_BASEURL}/templateImage/book-icon.png"
                    style="padding-right: 30px; width: 70px"
                  />
                </td>
                <td style="text-align: left">
                  <p
                    style="
                      color: #333333;
                      font-size: clamp(12px, 2vw, 16px);
                      line-height: 1.6;
                    "
                  >
                    A classroom notebook with your name written on it and the
                    class title.
                  </p>
                </td>
              </tr>
              <!-- <tr style="padding-top: 5px; padding-bottom: 5px">
                <td>
                  <img
                    src="${process.env.BACKEND_BASEURL}/templateImage/pencil-icon.png"
                    style="padding-right: 30px; width: 70px"
                  />
                </td>
                <td style="text-align: left">
                  <p
                    style="
                      color: #333333;
                      font-size: clamp(12px, 2vw, 16px);
                      line-height: 1.6;
                    "
                  >
                    A Pencil
                  </p>
                </td>
              </tr>
              <tr style="padding-top: 5px; padding-bottom: 5px">
                <td>
                  <img
                    src="${process.env.BACKEND_BASEURL}/templateImage/sharpner-icon.png"
                    style="padding-right: 30px; width: 70px"
                  />
                </td>
                <td style="text-align: left">
                  <p
                    style="
                      color: #333333;
                      font-size: clamp(12px, 2vw, 16px);
                      line-height: 1.6;
                    "
                  >
                    A sharpener
                  </p>
                </td>
              </tr>
              <tr style="padding-top: 5px; padding-bottom: 5px">
                <td>
                  <img
                    src="${process.env.BACKEND_BASEURL}/templateImage/eraser-icon.png"
                    style="padding-right: 30px; width: 70px"
                  />
                </td>
                <td style="text-align: left">
                  <p
                    style="
                      color: #333333;
                      font-size: clamp(12px, 2vw, 16px);
                      line-height: 1.6;
                    "
                  >
                    An eraser
                  </p>
                </td>
              </tr> -->
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding-left: 30px; padding-right: 30px">
            <table>
              <tr>
                <td>
                  <table style="max-width: 200px; width: 100%">
                    <tr style="padding-top: 5px; padding-bottom: 5px">
                      <td>
                        <img
                          src="${process.env.BACKEND_BASEURL}/templateImage/pencil-icon.png"
                          style="padding-right: 30px; width: 70px"
                        />
                      </td>
                      <td style="text-align: left">
                        <p
                          style="
                            color: #333333;
                            font-size: clamp(12px, 2vw, 16px);
                            line-height: 1.6;
                          "
                        >
                          A Pencil
                        </p>
                      </td>
                    </tr>
                    <tr style="padding-top: 5px; padding-bottom: 5px">
                      <td>
                        <img
                          src="${process.env.BACKEND_BASEURL}/templateImage/sharpner-icon.png"
                          style="padding-right: 30px; width: 70px"
                        />
                      </td>
                      <td style="text-align: left">
                        <p
                          style="
                            color: #333333;
                            font-size: clamp(12px, 2vw, 16px);
                            line-height: 1.6;
                          "
                        >
                          A sharpener
                        </p>
                      </td>
                    </tr>
                    <tr style="padding-top: 5px; padding-bottom: 5px">
                      <td>
                        <img
                          src="${process.env.BACKEND_BASEURL}/templateImage/eraser-icon.png"
                          style="padding-right: 30px; width: 70px"
                        />
                      </td>
                      <td style="text-align: left">
                        <p
                          style="
                            color: #333333;
                            font-size: clamp(12px, 2vw, 16px);
                            line-height: 1.6;
                          "
                        >
                          An eraser
                        </p>
                      </td>
                    </tr>
                  </table>
                </td>
                <td style="padding-left: 20%">
                  <img
                    style="max-width: 100%; width: 250px; height: auto"
                    src="${process.env.BACKEND_BASEURL}/templateImage/tech_checklist_eng_pic.png"
                    alt="link"
                  />
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding-left: 30px; padding-right: 30px">
            <h2
              style="
                padding: 10px;
                padding-left: 0;
                color: #333333;
                font-size: clamp(14px, 2.5vw, 24px);
              "
            >
              Technology Checklist
            </h2>
          </td>
        </tr>
        <tr>
          <td style="padding: 30px; padding-top: 0px">
            <table>
              <tr style="padding-top: 5px; padding-bottom: 5px">
                <td style="text-align: left">
                  <p
                    style="
                      color: #333333;
                      font-size: clamp(12px, 2vw, 16px);
                      line-height: 1.6;
                    "
                  >
                    Make sure you have Zoom application installed on your laptop
                    or desktop.
                  </p>
                </td>
                <td>
                  <img
                    src="${process.env.BACKEND_BASEURL}/templateImage/meet-icon.png"
                    style="padding-left: 20px; width: 70px"
                  />
                </td>
              </tr>
              <tr style="padding-top: 5px; padding-bottom: 5px">
                <td style="text-align: left">
                  <p
                    style="
                      color: #333333;
                      font-size: clamp(12px, 2vw, 16px);
                      line-height: 1.6;
                    "
                  >
                    Make sure you have a good Internet connection.
                  </p>
                </td>
                <td>
                  <img
                    src="${process.env.BACKEND_BASEURL}/templateImage/explorer-icon.png"
                    style="padding-left: 20px; width: 70px"
                  />
                </td>
              </tr>
              <tr style="padding-top: 5px; padding-bottom: 5px">
                <td style="text-align: left">
                  <p
                    style="
                      color: #333333;
                      font-size: clamp(12px, 2vw, 16px);
                      line-height: 1.6;
                    "
                  >
                    Use a laptop or desktop. Avoid using phones or tablets to
                    maximize the interaction with the teacher.
                  </p>
                </td>
                <td>
                  <img
                    src="${process.env.BACKEND_BASEURL}/templateImage/laptop-icon.png"
                    style="padding-left: 20px; width: 70px"
                  />
                </td>
              </tr>
              <tr style="padding-top: 5px; padding-bottom: 5px">
                <td style="text-align: left">
                  <p
                    style="
                      color: #333333;
                      font-size: clamp(12px, 2vw, 16px);
                      line-height: 1.6;
                    "
                  >
                    Pick a quiet space with good lighting conditions
                  </p>
                </td>
                <td>
                  <img
                    src="${process.env.BACKEND_BASEURL}/templateImage/light-icon.png"
                    style="padding-left: 20px; width: 70px"
                  />
                </td>
              </tr>
              <tr style="padding-top: 5px; padding-bottom: 5px">
                <td style="text-align: left">
                  <p
                    style="
                      color: #333333;
                      font-size: clamp(12px, 2vw, 16px);
                      line-height: 1.6;
                    "
                  >
                    Use a webcam with your teacher, facial interaction is key.
                  </p>
                </td>
                <td>
                  <img
                    src="${process.env.BACKEND_BASEURL}/templateImage/lamp-icon.png"
                    style="padding-left: 20px; width: 70px"
                  />
                </td>
              </tr>
              <tr style="padding-top: 5px; padding-bottom: 5px">
                <td style="text-align: left">
                  <p
                    style="
                      color: #333333;
                      font-size: clamp(12px, 2vw, 16px);
                      line-height: 1.6;
                    "
                  >
                    Do your homework.
                  </p>
                </td>
                <td>
                  <img
                    src="${process.env.BACKEND_BASEURL}/templateImage/list-icon.png"
                    style="padding-left: 20px; width: 70px"
                  />
                </td>
              </tr>
              <tr style="padding-top: 5px; padding-bottom: 5px">
                <td style="text-align: left">
                  <p
                    style="
                      color: #333333;
                      font-size: clamp(12px, 2vw, 16px);
                      line-height: 1.6;
                    "
                  >
                    Arrive on time.
                  </p>
                </td>
                <td>
                  <img
                    src="${process.env.BACKEND_BASEURL}/templateImage/clock-icon.png"
                    style="padding-left: 20px; width: 70px"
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
    </div>
  </body>
</html>
`;
};
export { technologyChecklistEng };
