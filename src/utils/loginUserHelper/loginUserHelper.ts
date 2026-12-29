import { UserRole } from "@prisma/client";
import { assignToken } from "../../services/auth/auth.services";

export const loginUser = async (user: any, res: any) => {
  let profileStatus = false;
  let timezone = null;

  switch (user.role) {
    case UserRole.ADMIN:
      profileStatus = !!user.Admin;
      timezone = user.Admin?.timezone;
      break;

    case UserRole.AGENT:
      profileStatus = !!user.Agent;
      timezone = user.Agent?.timezone;
      break;

    case UserRole.HR:
      profileStatus = !!user.Hr;
      timezone = user.Hr?.timezone;
      break;

    case UserRole.MAIN_SCHEDULER:
      profileStatus = !!user.MainScheduler;
      timezone = user.MainScheduler?.timezone;
      break;

    case UserRole.SCHEDULER:
      profileStatus = !!user.Scheduler;
      timezone = user.Scheduler?.timezone;
      break;

    case UserRole.TEACHER:
      profileStatus = !!user.Teacher;
      timezone = user.Teacher?.timezone;
      break;

    case UserRole.STUDENT:
      profileStatus = !!user.Student;
      timezone = user.Student?.timezone;
      break;

    case UserRole.LMS_MANAGER:
      profileStatus = !!user.LmsManager;
      timezone = user.LmsManager?.timezone;
      break;
  }

  const token = assignToken({
    id: user.id,
    tokenVersion: user.tokenVersion,
  });

  return res.status(200).json({
    token,
    User: {
      id: user.id,
      role: user.role,
      email: user.email,
      username: user.username,
      timezone,
      profileStatus,
    },
  });
};
