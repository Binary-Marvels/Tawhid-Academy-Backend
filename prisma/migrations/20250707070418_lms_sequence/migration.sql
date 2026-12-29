-- CreateTable
CREATE TABLE "CourseSequence" (
    "id" SERIAL NOT NULL,
    "subjectId" INTEGER NOT NULL,
    "courseId" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,

    CONSTRAINT "CourseSequence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UnitSequence" (
    "id" SERIAL NOT NULL,
    "courseId" INTEGER NOT NULL,
    "unitId" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,

    CONSTRAINT "UnitSequence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonSequence" (
    "id" SERIAL NOT NULL,
    "unitId" INTEGER NOT NULL,
    "lessonId" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,

    CONSTRAINT "LessonSequence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonQuizSequence" (
    "id" SERIAL NOT NULL,
    "lessonId" INTEGER NOT NULL,
    "quizId" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,

    CONSTRAINT "LessonQuizSequence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UnitQuizSequence" (
    "id" SERIAL NOT NULL,
    "unitId" INTEGER NOT NULL,
    "quizId" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,

    CONSTRAINT "UnitQuizSequence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CourseSequence_courseId_key" ON "CourseSequence"("courseId");

-- AddForeignKey
ALTER TABLE "CourseSequence" ADD CONSTRAINT "CourseSequence_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseSequence" ADD CONSTRAINT "CourseSequence_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitSequence" ADD CONSTRAINT "UnitSequence_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitSequence" ADD CONSTRAINT "UnitSequence_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonSequence" ADD CONSTRAINT "LessonSequence_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonSequence" ADD CONSTRAINT "LessonSequence_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonQuizSequence" ADD CONSTRAINT "LessonQuizSequence_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonQuizSequence" ADD CONSTRAINT "LessonQuizSequence_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitQuizSequence" ADD CONSTRAINT "UnitQuizSequence_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitQuizSequence" ADD CONSTRAINT "UnitQuizSequence_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
