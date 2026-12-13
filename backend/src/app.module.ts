import { Controller, Get, Module } from '@nestjs/common';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { CommentsModule } from './comments/comments.module';
import { PermissionModule } from './common/permissions/permission.module';
import { SecurityModule } from './common/security/security.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProjectsModule } from './projects/projects.module';
import { ReportsModule } from './reports/reports.module';
import { RequirementsModule } from './requirements/requirements.module';
import { SeedModule } from './seed/seed.module';
import { TasksModule } from './tasks/tasks.module';
import { PublicUploadsController, UploadsModule } from './uploads/uploads.module';

@Controller('health')
export class HealthController {
  @Get()
  check() {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }
}

@Module({
  imports: [
    PrismaModule,
    SecurityModule,
    PermissionModule,
    AuthModule,
    AdminModule,
    ProjectsModule,
    ReportsModule,
    RequirementsModule,
    UploadsModule,
    CommentsModule,
    TasksModule,
    SeedModule,
  ],
  controllers: [HealthController, PublicUploadsController],
})
export class AppModule {}
