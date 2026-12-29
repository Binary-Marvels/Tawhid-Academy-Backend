import { Request, Response } from 'express';
import db from '../../db';
import { SlotType, UserRole } from '@prisma/client';

const quitDetailCreate = async (req: Request, res: Response) => {
  try {
    const slots = await db.slot.findMany({
      where: {
        deleted: false,
        slotType: SlotType.REGULAR,
        QuitDetails: { is: null },
        OR: [
          { isParent: true, repeat: { not: 'no-repeat' } },
          { isParent: false, repeat: 'no-repeat', parentId: null },
        ],
      },
      orderBy: {
        addTimeStart: 'asc',
      },
      select: {
        id: true,
        addTimeStart: true,
        Course: {
          select: {
            id: true,
            title: true,
          },
        },
        User: {
          select: {
            role: true,
            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                User: {
                  select: {
                    username: true,
                  },
                },
              },
            },
            Student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                User: {
                  select: {
                    username: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    // Use a set to track courses and filter slots
    // Use a set to track unique combinations and filter slots
    const uniqueSlots = [];
    const uniqueCombinationsSet = new Set();

    for (const slot of slots) {
      const teacherId = slot?.User?.find(
        (u: any) => u?.role === UserRole.TEACHER
      )?.Teacher?.id;
      const studentId = slot?.User?.find(
        (u: any) => u?.role === UserRole.STUDENT
      )?.Student?.id;
      const courseId = slot?.Course?.id;

      if (teacherId && studentId && courseId) {
        const uniqueKey = `${courseId}-${teacherId}-${studentId}`;
        if (!uniqueCombinationsSet.has(uniqueKey)) {
          uniqueCombinationsSet.add(uniqueKey);
          uniqueSlots.push(slot);
        }
      }
    }

    // console.log('uniqueSlots===>>>', uniqueSlots.length, uniqueSlots);

    // create quit detail
    for (const [index, slot] of uniqueSlots.entries()) {
      console.log('slot number =======>>>', index + 1);

      const teacher = slot?.User?.find(
        (u: any) => u?.role === UserRole.TEACHER
      )?.Teacher;
      const student = slot?.User?.find(
        (u: any) => u?.role === UserRole.STUDENT
      )?.Student;

      if (teacher && student) {
        await db.quitDetails.create({
          data: {
            Teacher: { connect: { id: +teacher.id } },
            Student: { connect: { id: +student.id } },
            Slot: {
              connect: {
                id: +slot.id,
              },
            },
          },
        });
      }
    }

    return res.status(200).json({ count: uniqueSlots.length });
  } catch (error) {
    console.log('error in quitDetailCreate===>>>', error);
    return res.status(500).json({ message: 'Internal Server Error!', error });
  }
};

// const quitDetailCreate = async (req: Request, res: Response) => {
//   try {
//     const students = await db.user.findMany({
//       where: { deleted: false, role: UserRole.STUDENT },
//       select: {
//         id: true,
//         role: true,
//         username: true,
//         Student: { select: { id: true, firstName: true, lastName: true } },
//       },
//     });

//     const usersWithUnique = await Promise.all(
//       students?.map(async (student: any) => {
//         const slots = await db.slot.findMany({
//           where: {
//             User: { some: { id: student?.id } },
//             slotType: SlotType.REGULAR,
//             QuitDetails: { is: null },
//             deleted: false,
//             OR: [
//               { isParent: true, repeat: { not: 'no-repeat' } },
//               { isParent: false, repeat: 'no-repeat', parentId: null },
//             ],
//           },
//           include: {
//             QuitDetails: true,
//             User: {
//               // where: { role: UserRole.TEACHER },
//               select: {
//                 id: true,
//                 username: true,
//                 role: true,
//                 Teacher: {
//                   select: { id: true, firstName: true, lastName: true },
//                 },
//                 Student: {
//                   select: { id: true, firstName: true, lastName: true },
//                 },
//               },
//             },
//             Course: true,
//           },
//           orderBy: { createdAt: 'asc' },
//         });

//         const uniqueTeacherFirstSlots: any = [];
//         const teacherIds = new Set();

//         for (const slot of slots) {
//           if (slot?.User[0] && !teacherIds.has(slot?.User[0]?.id)) {
//             console.log(
//               'slot===>>>',
//               slot.slotType,
//               slot.status,
//               slot.repeat,
//               slot.Course?.title,
//               slot.addTimeStart,
//               slot.addTimeEnd
//             );
//             slot?.User.forEach((user: any) => console.log('user===>>', user));
//             uniqueTeacherFirstSlots.push(slot);
//             teacherIds.add(slot?.User[0]?.id);
//           } else if (slot?.User[0] && teacherIds.has(slot?.User[0]?.id)) {
//             const isStartTimeUnique = !uniqueTeacherFirstSlots.some(
//               (uniqueSlot: any) =>
//                 // uniqueSlot.addTimeStart === slot.addTimeStart &&
//                 // uniqueSlot.addTimeEnd === slot.addTimeEnd &&
//                 uniqueSlot.timeStartInMin === slot.timeStartInMin &&
//                 uniqueSlot.timeEndInMin === slot.timeEndInMin &&
//                 uniqueSlot?.Course?.title === slot?.Course?.title
//             );
//             if (isStartTimeUnique) {
//               console.log(
//                 'slot===>>>',
//                 slot.slotType,
//                 slot.status,
//                 slot.repeat,
//                 slot.addTimeStart,
//                 slot.Course?.title,
//                 slot.addTimeEnd
//               );
//               slot?.User.forEach((user: any) => console.log('user===>>', user));
//               uniqueTeacherFirstSlots.push(slot);
//             }
//           }
//         }

//         return { ...student, slots: uniqueTeacherFirstSlots };
//       })
//     );
//     let createQuitDetail: any = [];

//     for (const user of usersWithUnique) {
//       for (const slot of user?.slots) {
//         const teacher = slot?.User?.find(
//           (user: any) => user.role === UserRole.TEACHER
//         );
//         const detail = await db.quitDetails.create({
//           data: {
//             Slot: { connect: { id: slot?.id } },
//             Student: { connect: { id: user?.Student?.id } },
//             Teacher: { connect: { id: +teacher?.Teacher?.id } },
//           },
//         });
//         createQuitDetail.push(detail);
//       }
//     }

//     return res
//       .status(200)
//       .json({ count: createQuitDetail.length, createQuitDetail });
//   } catch (error) {
//     console.log(error);
//     return res.status(500).json({ message: 'Internal Server Error!', error });
//   }
// };

export { quitDetailCreate };
